"""Validate embedded C2PA data on the original bytes."""
import json
import os
import sys
from pathlib import Path
from c2pa import Context, Reader, C2paError

settings = {"verify": {"verify_after_reading": True, "verify_trust": True,
                       "remote_manifest_fetch": False, "ocsp_fetch": False}}
try:
    if os.environ.get("C2PA_TRUST_ANCHORS"):
        settings["trust"] = {"trust_anchors": Path(os.environ["C2PA_TRUST_ANCHORS"]).read_text(encoding="utf-8")}
    with Context.from_dict(settings) as context, Reader(Path(sys.argv[1]), context=context) as reader:
        report = json.loads(reader.json())
        report["validation_state"] = reader.get_validation_state()
        print(json.dumps(report))
except C2paError.ManifestNotFound:
    print(json.dumps({"status": "none_found"}))
except C2paError.NotSupported:
    print(json.dumps({"status": "unsupported_media"}))
except Exception:
    print(json.dumps({"status": "verification_failed"}))
