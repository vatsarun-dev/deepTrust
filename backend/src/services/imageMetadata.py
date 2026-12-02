"""Read selected attribution fields without returning GPS or serial numbers."""
import json
import sys
from xml.etree import ElementTree
from PIL import Image

fields = {271: "Make", 272: "Model", 305: "Software", 36867: "DateTimeOriginal",
          42036: "LensModel", 306: "ModifyDate"}
allowed = set(fields.values()) | {"CreatorTool", "DigitalSourceType", "digitalSourceType"}
with Image.open(sys.argv[1]) as image:
    result = {"Format": image.format, "Width": image.width, "Height": image.height}
    exif = image.getexif()
    for directory in (exif, exif.get_ifd(34665)):
        for tag, name in fields.items():
            if directory.get(tag):
                result[name] = str(directory[tag])[:200]
    if image.info.get("Software"):
        result["Software"] = str(image.info["Software"])[:200]
    xmp = image.info.get("xmp") or image.info.get("XML:com.adobe.xmp")
    if xmp and len(xmp) < 262144:
        for element in ElementTree.fromstring(xmp).iter():
            for key, value in [(element.tag, element.text), *element.attrib.items()]:
                name = key.split("}")[-1]
                if name in allowed and value:
                    result[name] = str(value).strip()[:200]
    print(json.dumps(result))
