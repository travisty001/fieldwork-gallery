"""Run with python tools/test_refinement.py."""
import io
import runpy
import tempfile
import unittest
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

api = runpy.run_path(str(Path(__file__).with_name("standard-model-refinement")))
enhance = api["enhance"]


class RefinementTests(unittest.TestCase):
    def setUp(self):
        self.image = Image.fromarray(np.random.default_rng(42).integers(
            0, 256, (1031, 43, 4), dtype=np.uint8))
        self.doc = {
            "asset": {"version": "2.0"},
            "buffers": [{"byteLength": 4}],
            "bufferViews": [{"buffer": 0, "byteLength": 4}],
            "images": [{"uri": "normal.jpg"}, {"uri": "base%20color.png"}],
            "textures": [{"source": 1}, {"source": 0}],
            "materials": [{"pbrMetallicRoughness": {"baseColorTexture": {"index": 0}},
                           "normalTexture": {"index": 1}}],
        }

    def test_strips_match_full_frame_and_preserve_alpha(self):
        result = enhance(self.image, 1)
        self.assertEqual(result.tobytes(), enhance(self.image, 1, rows=2048).tobytes())
        self.assertEqual(result.getchannel("A").tobytes(), self.image.getchannel("A").tobytes())
        self.assertEqual(enhance(self.image, 0).tobytes(), self.image.tobytes())

    def test_limits(self):
        gray = self.image.convert("L")
        result = np.asarray(enhance(self.image, 1).convert("L"))
        self.assertTrue((result >= np.asarray(gray.filter(ImageFilter.MinFilter(3)))).all())
        self.assertTrue((result <= np.asarray(gray.filter(ImageFilter.MaxFilter(3)))).all())

    def test_nested_zip_reversed_images(self):
        normal = io.BytesIO()
        self.image.convert("RGB").save(normal, "JPEG")
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "scan.zip"
            with zipfile.ZipFile(path, "w") as archive:
                archive.writestr("scan/model.glb", api["pack"](self.doc, b"mesh"))
                archive.writestr("scan/normal.jpg", normal.getvalue())
                archive.writestr("scan/base color.png", api["png"](self.image))
            doc, data = api["unpack"](api["process"](path, 1, False))
            self.assertEqual(data[:4], b"mesh")
            self.assertEqual(api["embedded"](doc, data, doc["images"][0]), normal.getvalue())
            self.assertEqual(api["embedded"](doc, data, doc["images"][1]),
                             api["png"](enhance(self.image, 1)))

    def test_conflicting_roles(self):
        self.doc["textures"][1]["source"] = 1
        with self.assertRaises(ValueError):
            api["base_images"](self.doc)

    def test_truncation(self):
        with self.assertRaises(ValueError):
            api["unpack"](api["pack"](self.doc, b"mesh")[:-1])


if __name__ == "__main__":
    unittest.main()
