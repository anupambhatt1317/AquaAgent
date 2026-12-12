import base64
import io
import json
import math
import urllib.request
import urllib.error
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageOps

from config import logger, settings


ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP", "BMP"}


def _strip_exif_and_create_thumbnail(img: Image.Image, max_dim: int = 720) -> Tuple[Image.Image, str]:
    """Normalize orientation, strip EXIF/GPS metadata for privacy, and produce a clean base64 JPEG thumbnail."""
    clean_img = ImageOps.exif_transpose(img).convert("RGB")
    thumb = clean_img.copy()
    thumb.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    thumb.save(buf, format="JPEG", quality=82)
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return clean_img, f"data:image/jpeg;base64,{b64}"


def _merge_grid_cells(mask: np.ndarray, defect_type: str, score_grid: np.ndarray, grid_rows: int, grid_cols: int) -> List[Dict[str, Any]]:
    """Connected-component BFS over anomalous grid cells to emit merged percentage bounding boxes."""
    visited = np.zeros_like(mask, dtype=bool)
    boxes: List[Dict[str, Any]] = []

    for r in range(grid_rows):
        for c in range(grid_cols):
            if not mask[r, c] or visited[r, c]:
                continue
            queue = [(r, c)]
            visited[r, c] = True
            cells = []
            while queue:
                cr, cc = queue.pop(0)
                cells.append((cr, cc))
                for dr in (-1, 0, 1):
                    for dc in (-1, 0, 1):
                        nr, nc = cr + dr, cc + dc
                        if 0 <= nr < grid_rows and 0 <= nc < grid_cols and mask[nr, nc] and not visited[nr, nc]:
                            visited[nr, nc] = True
                            queue.append((nr, nc))

            if len(cells) < 2 and float(score_grid[r, c]) < 0.72:
                continue

            min_r = min(x[0] for x in cells)
            max_r = max(x[0] for x in cells)
            min_c = min(x[1] for x in cells)
            max_c = max(x[1] for x in cells)

            avg_score = float(np.mean([score_grid[cr, cc] for cr, cc in cells]))
            max_score = float(np.max([score_grid[cr, cc] for cr, cc in cells]))
            conf = round(min(0.92, max(0.52, 0.48 + 0.32 * avg_score + 0.12 * max_score)), 2)

            x_pct = round((min_c / grid_cols) * 100.0, 1)
            y_pct = round((min_r / grid_rows) * 100.0, 1)
            w_pct = round(((max_c - min_c + 1) / grid_cols) * 100.0, 1)
            h_pct = round(((max_r - min_r + 1) / grid_rows) * 100.0, 1)

            severity = "HIGH" if conf >= 0.78 or len(cells) >= 6 else "MEDIUM" if conf >= 0.62 else "LOW"
            boxes.append({
                "defect_type": defect_type,
                "x": x_pct,
                "y": y_pct,
                "width": w_pct,
                "height": h_pct,
                "confidence": conf,
                "severity": severity,
                "region_cells": len(cells),
            })

    return boxes


class PipelineDefectDetector:
    """
    Prototype Computer Vision Surface Inspector for Water Pipelines.
    Performs spatial feature extraction (Sobel gradient cracks, oxidized rust-hue segmentation,
    and moisture/seepage dampness contrast) with optional Gemini Vision augmentation when GEMINI_API_KEY is set.
    """

    def analyze_image(self, raw_bytes: bytes, filename: str = "pipeline.jpg") -> Dict[str, Any]:
        if not raw_bytes:
            raise ValueError("Empty image payload.")
        if len(raw_bytes) > settings.MAX_UPLOAD_BYTES:
            raise ValueError(f"Image exceeds maximum allowed size of {settings.MAX_UPLOAD_MB} MB.")

        try:
            with Image.open(io.BytesIO(raw_bytes)) as img:
                fmt = (img.format or "").upper()
                if fmt and fmt not in ALLOWED_FORMATS:
                    raise ValueError(f"Unsupported image format '{fmt}'. Allowed: JPEG, PNG, WEBP, BMP.")
                img.load()
                clean_img, thumbnail_b64 = _strip_exif_and_create_thumbnail(img)
        except ValueError:
            raise
        except Exception as exc:
            raise ValueError(f"Invalid or corrupted image file: {exc}") from exc

        # Resize working copy for deterministic fast analysis
        work_w, work_h = 360, 270
        work = clean_img.resize((work_w, work_h), Image.Resampling.BILINEAR)
        arr = np.asarray(work, dtype=np.float32)  # H x W x 3 (RGB)

        r_ch = arr[:, :, 0]
        g_ch = arr[:, :, 1]
        b_ch = arr[:, :, 2]

        # Luminance & Sobel-like gradient magnitude
        lum = 0.299 * r_ch + 0.587 * g_ch + 0.114 * b_ch
        gx = np.abs(np.diff(lum, axis=1, prepend=lum[:, :1]))
        gy = np.abs(np.diff(lum, axis=0, prepend=lum[:1, :]))
        grad = np.hypot(gx, gy)

        # 1. Rust / Corrosion pixel mask (warm orange/brown oxidized metal)
        rust_mask = (
            (r_ch > 90.0)
            & (r_ch > g_ch + 16.0)
            & (g_ch > b_ch + 8.0)
            & ((r_ch - b_ch) > 36.0)
            & (g_ch < 175.0)
        )

        # 2. Surface Crack pixel mask (sharp dark discontinuity + strong local edge gradient)
        local_mean = np.asarray(
            Image.fromarray(lum.astype(np.uint8)).filter(ImageFilter.BoxBlur(7)),
            dtype=np.float32,
        )
        crack_mask = ((local_mean - lum) > 34.0) & (grad > 38.0) & (~rust_mask)

        # 3. Moisture / Seepage pixel mask (genuinely dark damp stain vs surrounding surface + low chroma)
        chroma = np.maximum(np.maximum(r_ch, g_ch), b_ch) - np.minimum(np.minimum(r_ch, g_ch), b_ch)
        dark_damp = (lum < 95.0) & ((local_mean - lum) > 22.0) & (chroma < 28.0) & (~crack_mask)
        sheen = (lum > 234.0) & (chroma < 22.0)

        # Evaluate over 12x9 spatial grid
        grid_rows, grid_cols = 9, 12
        cell_h = work_h // grid_rows
        cell_w = work_w // grid_cols

        crack_grid = np.zeros((grid_rows, grid_cols), dtype=np.float32)
        rust_grid = np.zeros((grid_rows, grid_cols), dtype=np.float32)
        moisture_grid = np.zeros((grid_rows, grid_cols), dtype=np.float32)

        for gr in range(grid_rows):
            for gc in range(grid_cols):
                y0, y1 = gr * cell_h, (gr + 1) * cell_h
                x0, x1 = gc * cell_w, (gc + 1) * cell_w
                c_frac = float(np.mean(crack_mask[y0:y1, x0:x1]))
                r_frac = float(np.mean(rust_mask[y0:y1, x0:x1]))
                d_frac = float(np.mean(dark_damp[y0:y1, x0:x1]))
                s_frac = float(np.mean(sheen[y0:y1, x0:x1]))

                crack_grid[gr, gc] = min(1.0, c_frac * 9.0)
                rust_grid[gr, gc] = min(1.0, r_frac * 4.2)
                moisture_grid[gr, gc] = min(1.0, (d_frac * 4.5) + (s_frac * 3.5 if d_frac > 0.05 else 0.0))

        crack_boxes = _merge_grid_cells(crack_grid > 0.44, "SURFACE_CRACK", crack_grid, grid_rows, grid_cols)
        rust_boxes = _merge_grid_cells(rust_grid > 0.42, "CORROSION_RUST", rust_grid, grid_rows, grid_cols)
        moisture_boxes = _merge_grid_cells(moisture_grid > 0.54, "MOISTURE_SEEPAGE", moisture_grid, grid_rows, grid_cols)

        all_boxes = crack_boxes + rust_boxes + moisture_boxes
        all_boxes.sort(key=lambda b: b["confidence"], reverse=True)
        top_boxes = all_boxes[:6]

        overall_rust_pct = round(float(np.mean(rust_mask)) * 100.0, 2)
        overall_crack_pct = round(float(np.mean(crack_mask)) * 100.0, 2)
        overall_damp_pct = round(float(np.mean(dark_damp)) * 100.0, 2)
        edge_density = round(float(np.mean(grad > 25.0)) * 100.0, 2)

        analysis_mode = "LOCAL_CV_HEURISTIC"
        vision_note = (
            "Analyzed locally via Pillow/NumPy spatial CV heuristics (edge discontinuity, oxidized hue clustering, "
            "and moisture contrast). Not a custom-trained deep learning object detector."
        )

        if top_boxes:
            primary = top_boxes[0]
            primary_defect = primary["defect_type"]
            confidence = primary["confidence"]
            severity = "HIGH" if any(b["severity"] == "HIGH" for b in top_boxes) else primary["severity"]
            status = "DEFECT_DETECTED"
            summary = self._build_summary(primary_defect, len(top_boxes), confidence)
            recommended_action = self._build_action(primary_defect, severity)
        else:
            primary_defect = "NONE"
            confidence = round(max(0.68, min(0.91, 0.88 - (overall_rust_pct * 0.015 + overall_crack_pct * 0.03))), 2)
            severity = "NORMAL"
            status = "NO_DEFECT"
            summary = "No significant crack fractures, heavy corrosion patches, or active seepage signatures detected in image."
            recommended_action = "Pipeline surface appears visually nominal. Continue scheduled field inspection."

        # Optional Gemini Vision enhancement if API key is explicitly configured
        if settings.GEMINI_API_KEY:
            gemini_note = self._try_gemini_vision(thumbnail_b64)
            if gemini_note:
                analysis_mode = "LOCAL_CV_PLUS_GEMINI_VISION"
                vision_note = gemini_note

        ts = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        safe_name = os_safe_filename(filename)

        return {
            "filename": safe_name,
            "timestamp": ts,
            "status": status,
            "primary_defect": primary_defect,
            "severity": severity,
            "confidence": confidence,
            "bounding_boxes": top_boxes,
            "analysis_mode": analysis_mode,
            "model_transparency_note": vision_note,
            "summary": summary,
            "recommended_action": recommended_action,
            "metrics": {
                "rust_coverage_pct": overall_rust_pct,
                "crack_pixel_pct": overall_crack_pct,
                "moisture_patch_pct": overall_damp_pct,
                "edge_density_pct": edge_density,
                "regions_flagged": len(top_boxes),
                "exif_stripped": True,
            },
            "thumbnail_b64": thumbnail_b64,
            "operator_verified": "PENDING",
        }

    def _build_summary(self, defect_type: str, region_count: int, confidence: float) -> str:
        pct = int(confidence * 100)
        if defect_type == "SURFACE_CRACK":
            return f"Detected {region_count} structural discontinuity region(s) consistent with pipeline surface cracking or fracture (~{pct}% heuristic confidence)."
        if defect_type == "CORROSION_RUST":
            return f"Detected {region_count} oxidized surface cluster(s) indicating external pipe corrosion / rust scaling (~{pct}% heuristic confidence)."
        if defect_type == "MOISTURE_SEEPAGE":
            return f"Detected {region_count} dampness / specular sheen zone(s) suggesting possible water seepage or pinhole weeping (~{pct}% heuristic confidence)."
        return f"Detected {region_count} surface anomaly region(s) (~{pct}% confidence)."

    def _build_action(self, defect_type: str, severity: str) -> str:
        if defect_type == "SURFACE_CRACK":
            return (
                "URGENT: Dispatch field technician to verify crack depth, reduce section pressure via control valve, and prepare repair clamp."
                if severity == "HIGH"
                else "Inspect flagged crack zone on-site and monitor downstream pressure for micro-leakage."
            )
        if defect_type == "CORROSION_RUST":
            return "Clean oxidized scale, measure wall thickness, and apply anti-corrosion epoxy sleeve / replacement section."
        if defect_type == "MOISTURE_SEEPAGE":
            return "Wipe pipe joint dry and check under operating pressure for active weeping or gasket failure."
        return "Schedule physical verification by field operator."

    def _try_gemini_vision(self, data_url: str) -> Optional[str]:
        """Optional secondary visual summary via Gemini API when GEMINI_API_KEY is configured."""
        try:
            b64_payload = data_url.split(",", 1)[1]
            url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key={settings.GEMINI_API_KEY}"
            body = json.dumps({
                "contents": [{
                    "parts": [
                        {"text": "Briefly inspect this water pipeline photo in 2 sentences: note any visible cracks, rust corrosion, or water leakage. Do not invent defects if none are visible."},
                        {"inline_data": {"mime_type": "image/jpeg", "data": b64_payload}},
                    ]
                }]
            }).encode("utf-8")
            req = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"}, method="POST")
            with urllib.request.urlopen(req, timeout=8) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                candidates = data.get("candidates", [])
                if candidates:
                    parts = candidates[0].get("content", {}).get("parts", [])
                    if parts and "text" in parts[0]:
                        return parts[0]["text"].strip()
        except Exception as exc:
            logger.warning("Optional Gemini Vision call skipped/failed: %s", exc)
        return None


def os_safe_filename(name: str) -> str:
    base = name.replace("\\", "/").split("/")[-1]
    cleaned = "".join(ch if (ch.isalnum() or ch in "._-") else "_" for ch in base)
    return cleaned[:80] or "pipeline_upload.jpg"


def generate_sample_pipeline_image(sample_kind: str) -> bytes:
    """
    Generates realistic synthetic pipeline test images (crack, corrosion, healthy)
    so judges/operators can immediately test CV upload without needing external files.
    """
    w, h = 640, 420
    img = Image.new("RGB", (w, h), (225, 232, 238))
    draw = ImageDraw.Draw(img)

    # Background concrete/soil wall texture
    rng = np.random.default_rng(42 if sample_kind == "crack" else 99 if sample_kind == "corrosion" else 7)
    bg = np.full((h, w, 3), [215, 223, 230], dtype=np.int16)
    noise = rng.integers(-10, 11, size=(h, w, 3))
    bg = np.clip(bg + noise, 0, 255).astype(np.uint8)
    img = Image.fromarray(bg)
    draw = ImageDraw.Draw(img)

    # Draw horizontal metallic/PVC pipeline cylinder across center
    pipe_top, pipe_bot = 125, 295
    for y in range(pipe_top, pipe_bot):
        rel = (y - pipe_top) / (pipe_bot - pipe_top)
        shade = int(125 + 65 * math.sin(rel * math.pi))
        draw.line([(0, y), (w, y)], fill=(shade - 12, shade, shade + 10))

    # Pipe flange joint on left
    draw.rectangle([110, pipe_top - 12, 138, pipe_bot + 12], fill=(95, 110, 125), outline=(65, 78, 90), width=2)

    if sample_kind == "crack":
        # Jagged dark fracture + damp leakage stain below crack
        pts = [(290, 155), (312, 185), (304, 212), (328, 240), (318, 272), (335, 290)]
        draw.line(pts, fill=(24, 26, 30), width=5)
        draw.line([(p[0] + 3, p[1] + 1) for p in pts], fill=(45, 48, 52), width=2)
        # Damp darkened wet ring around crack
        draw.ellipse([282, 255, 365, 345], fill=(60, 72, 82))
        draw.ellipse([305, 275, 345, 315], fill=(40, 48, 55))

    elif sample_kind == "corrosion":
        # Rust/oxidized patches along pipe body & flange
        for cx, cy, rx, ry in [(260, 200, 48, 32), (360, 235, 58, 36), (125, 210, 26, 40)]:
            for _ in range(180):
                px = int(cx + rng.normal(0, rx * 0.45))
                py = int(cy + rng.normal(0, ry * 0.45))
                rad = int(rng.integers(3, 9))
                col = (int(rng.integers(145, 195)), int(rng.integers(68, 105)), int(rng.integers(25, 55)))
                draw.ellipse([px - rad, py - rad, px + rad, py + rad], fill=col)

    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


defect_detector = PipelineDefectDetector()
