"""Set up and test the YatraReady chatbot on Pinecone.

1. Uploads the knowledge files (yatraready-faq.md, yatraready-knowledge.md)
   to your Pinecone Assistant "yatraready".
2. Lets you chat with it in this window to check its answers.

How to run (Windows):
    pip install --upgrade pinecone
    python setup_yatraready.py

Run it from this pinecone/ folder (it sits next to the two .md files).
It asks for your Pinecone API key when it starts, so the key is never saved in the code.
"""
import getpass
import os
import sys
from pathlib import Path

from pinecone import Message, NotFoundError, Pinecone
from pinecone.models.assistant.streaming import StreamContentChunk

ASSISTANT_NAME = "yatraready"
FILES = ["yatraready-faq.md", "yatraready-knowledge.md"]
INSTRUCTIONS = (
    "You are the YatraReady website assistant. YatraReady helps pilgrimage tour operators in India "
    "(Char Dham, Amarnath, Vaishno Devi) collect and AI-check pilgrims' documents. "
    "Answer only from the uploaded YatraReady files; if the answer isn't there, say so and suggest the "
    "contact form on the website. Reply in the language the visitor writes in (English, Hindi, Gujarati "
    "or Marathi). Keep answers short and friendly. Never ask for or accept OTPs, Aadhaar numbers or other "
    "ID details. Don't promise bookings, registrations or payments; YatraReady is an early prototype."
)

here = Path(__file__).resolve().parent
api_key = os.getenv("PINECONE_API_KEY") or getpass.getpass("Paste your Pinecone API key (hidden) and press Enter: ").strip()
if not api_key:
    sys.exit("No API key given.")
pc = Pinecone(api_key=api_key)

# --- 1. Make sure the assistant exists, and set its instructions -------------
try:
    pc.assistants.describe(name=ASSISTANT_NAME)
    pc.assistants.update(name=ASSISTANT_NAME, instructions=INSTRUCTIONS)
    print(f"✓ Found assistant '{ASSISTANT_NAME}' and updated its instructions.")
except Exception as e:
    if isinstance(e, NotFoundError) or "404" in str(e) or "not found" in str(e).lower():
        print(f"Assistant '{ASSISTANT_NAME}' not found, creating it…")
        pc.assistants.create(name=ASSISTANT_NAME, instructions=INSTRUCTIONS, timeout=None)
        print("✓ Created.")
    else:
        sys.exit(f"✗ Couldn't reach Pinecone: {e}\nCheck that your API key is correct.")

# --- 2. Upload knowledge files (replacing older copies with the same name) ---
existing = {f.name: f.id for f in pc.assistants.list_files(assistant_name=ASSISTANT_NAME)}
for name in FILES:
    path = here / name
    if not path.exists():
        print(f"! Skipping {name}: not found next to this script.")
        continue
    if "[FILL IN" in path.read_text(encoding="utf-8"):
        print(f"! Note: {name} still has [FILL IN] placeholders. Edit them and run this again later.")
    if name in existing:
        pc.assistants.delete_file(assistant_name=ASSISTANT_NAME, file_id=existing[name])
        print(f"  Replaced old copy of {name}")
    print(f"  Uploading {name}… (waits until Pinecone has processed it)")
    f = pc.assistants.upload_file(assistant_name=ASSISTANT_NAME, file_path=str(path), timeout=None)
    print(f"✓ {f.name}: {f.status}")

# --- 3. Chat to test it ------------------------------------------------------
print("\nNow ask the chatbot something (e.g. 'Which documents do pilgrims upload?'). Type 'quit' to exit.\n")
history: list[Message] = []
while True:
    try:
        q = input("You: ").strip()
    except (EOFError, KeyboardInterrupt):
        break
    if not q:
        continue
    if q.lower() in {"quit", "exit"}:
        break
    history.append(Message(role="user", content=q))
    print("Bot: ", end="", flush=True)
    answer = ""
    try:
        for chunk in pc.assistants.chat(assistant_name=ASSISTANT_NAME, messages=history, stream=True):
            if isinstance(chunk, StreamContentChunk):
                answer += chunk.delta.content
                print(chunk.delta.content, end="", flush=True)
    except Exception as e:
        print(f"\n✗ {e}")
        history.pop()
        continue
    print("\n")
    history.append(Message(role="assistant", content=answer))
