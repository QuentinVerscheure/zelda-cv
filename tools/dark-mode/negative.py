"""Négatif d'un PNG à palette (ex. Links_Default.png -> Links_Default_dark.png).

Inverse chaque couleur de la palette (PLTE) : 255 - R, 255 - G, 255 - B. Les pixels, la
transparence (tRNS) et la taille ne changent pas, donc l'atlas .json d'origine reste valable.
Python 3 seul, sans dépendance.

Usage : python negative.py <entrée.png> <sortie.png>
"""
import struct
import sys
import zlib

PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"


def chunks(data):
    pos = len(PNG_SIGNATURE)
    while pos < len(data):
        (length,) = struct.unpack(">I", data[pos:pos + 4])
        kind = data[pos + 4:pos + 8]
        yield kind, data[pos + 8:pos + 8 + length]
        pos += 12 + length


def chunk(kind, body):
    return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body))


def negative(data):
    if not data.startswith(PNG_SIGNATURE):
        raise ValueError("pas un fichier PNG")
    out = [PNG_SIGNATURE]
    for kind, body in chunks(data):
        if kind == b"IHDR" and body[9] != 3:
            raise ValueError("PNG sans palette (color type %d) : non géré" % body[9])
        if kind == b"PLTE":
            body = bytes(255 - b for b in body)
        out.append(chunk(kind, body))
    return b"".join(out)


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    with open(sys.argv[1], "rb") as f:
        result = negative(f.read())
    with open(sys.argv[2], "wb") as f:
        f.write(result)
