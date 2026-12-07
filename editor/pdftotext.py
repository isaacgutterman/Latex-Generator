import sys
from PyPDF2 import PdfReader

reader = PdfReader(sys.argv[1])
pages = []
for page in reader.pages:
    pages.append(page.extract_text() or "")
sys.stdout.buffer.write("\f".join(pages).encode("utf-8"))
