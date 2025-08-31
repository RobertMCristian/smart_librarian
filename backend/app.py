import os
import json
from typing import List, Dict, Any, Optional

from fastapi import FastAPI, UploadFile, File, Form
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

import httpx
import base64
import tempfile
import pyttsx3

import chromadb
from chromadb.utils import embedding_functions
from openai import OpenAI


BOOKS_PATH = os.environ.get("BOOK_SUMMARIES_PATH", os.path.join(os.path.dirname(__file__), "book_summaries.json"))
CHROMA_PATH = os.environ.get("CHROMA_PATH", os.path.join(os.path.dirname(__file__), "chroma_db"))
OPENAI_MODEL = os.environ.get("OPENAI_MODEL", "gpt-4o-mini")
EMBED_MODEL = os.environ.get("EMBED_MODEL", "text-embedding-3-small")

PROFANITY_API_URL = os.environ.get("PROFANITY_API_URL", "https://vector.profanity.dev")
PROFANITY_API_TIMEOUT = float(os.environ.get("PROFANITY_API_TIMEOUT", "2.5"))
PROFANITY_LOCAL = {"fuck", "shit", "bitch", "asshole", "dick", "pula", "muie", "handicapat", "idiot", "prost", "retard"}

TTS_MODEL = os.environ.get("TTS_MODEL", "gpt-4o-mini-tts")
TTS_VOICE = os.environ.get("TTS_VOICE", "alloy")
STT_MODEL_PRIMARY = os.environ.get("STT_MODEL_PRIMARY", "gpt-4o-mini-transcribe")
STT_MODEL_FALLBACK = os.environ.get("STT_MODEL_FALLBACK", "whisper-1")


def load_books(path: str) -> List[Dict[str, Any]]:
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)

def prepare_collection(books: List[Dict[str, Any]]):
    os.makedirs(CHROMA_PATH, exist_ok=True)
    client = chromadb.PersistentClient(path=CHROMA_PATH)
    embedder = embedding_functions.OpenAIEmbeddingFunction(
        api_key=os.environ.get("OPENAI_API_KEY"),
        model_name=EMBED_MODEL
    )
    collection = client.get_or_create_collection(
        name="books",
        embedding_function=embedder,
        metadata={"hnsw:space": "cosine"},
    )

    existing = set(collection.get().get("ids") or [])
    to_docs, to_ids, to_meta = [], [], []
    for b in books:
        tid = b["title"]
        if tid in existing:
            continue
        doc = f"Title: {b['title']}\nSummary: {b['summary']}\nThemes: {', '.join(b.get('themes', []))}"
        to_docs.append(doc)
        to_ids.append(tid)
        
        to_meta.append({"title": b["title"], "themes": ", ".join(b.get("themes", []))})
    if to_docs:
        collection.add(documents=to_docs, ids=to_ids, metadatas=to_meta)
    return collection

def get_summary_by_title(title: Optional[str], books: List[Dict[str, Any]]) -> Optional[str]:
    if not title:
        return None
    tnorm = title.strip().lower()
    for b in books:
        if b["title"].strip().lower() == tnorm:
            return b["summary"]
    return None

def search_books(collection, query: str, k: int = 3):
    res = collection.query(query_texts=[query], n_results=k)
    hits = []
    for i in range(len(res["ids"][0])):
        hits.append({
            "id": res["ids"][0][i],
            "document": res["documents"][0][i],
            "metadata": res["metadatas"][0][i],
            "distance": res["distances"][0][i] if "distances" in res else None
        })
    return hits


def contains_profanity_local(text: str) -> bool:
    tokens = {t.strip(".,!?;:()[]{}\"'").lower() for t in (text or "").split()}
    return any(t in PROFANITY_LOCAL for t in tokens)

def check_profanity_api(text: str):
    """
    Return: (is_profane: bool, score: Optional[float], flagged: Optional[str])
    """
    words = (text or "").split()
    trimmed = " ".join(words[:35])[:1000]
    try:
        with httpx.Client(timeout=PROFANITY_API_TIMEOUT) as client:
            r = client.post(PROFANITY_API_URL, json={"message": trimmed}, headers={"Content-Type": "application/json"})
        if r.status_code == 200:
            data = r.json()
            return bool(data.get("isProfanity")), float(data.get("score")) if data.get("score") is not None else None, data.get("flaggedFor")
    except Exception:
        pass
    return contains_profanity_local(text), None, None

app = FastAPI(title="Smart Librarian API", version="1.2.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"]
)

BOOKS = load_books(BOOKS_PATH)
COLLECTION = prepare_collection(BOOKS)
OPENAI_CLIENT = OpenAI()

class ChatRequest(BaseModel):
    question: str
    generate_image: bool = False

class ChatResponse(BaseModel):
    response: str
    recommended_title: Optional[str] = None
    summary: Optional[str] = None
    image_b64: Optional[str] = None

@app.get("/api/health")
def health():
    return {"ok": True}

@app.get("/api/books")
def list_books():
    return [{"title": b["title"], "themes": b.get("themes", [])} for b in BOOKS]

@app.post("/api/chat", response_model=ChatResponse)
def chat(req: ChatRequest):
    if not req.question or not req.question.strip():
        return ChatResponse(response="Te rog scrie o intrebare.")
    is_prof, score, flagged = check_profanity_api(req.question)
    if is_prof:
        polite = "Prefer sa pastram conversatia civilizata. Te rog reformuleaza fara cuvinte jignitoare."
        if flagged and score is not None:
            polite += f" (detectat: '{flagged}', scor: {score:.2f})"
        return ChatResponse(response=polite)

    hits = search_books(COLLECTION, req.question, k=3)
    if not hits:
        return ChatResponse(response="Nu am găsit candidați potriviți.")
    context_snippets = "\n\n".join([h["document"] for h in hits])
    candidate_titles = [h.get("metadata", {}).get("title") for h in hits if h.get("metadata")]

    tools = [{
        "type": "function",
        "function": {
            "name": "get_summary_by_title",
            "description": "Returnează rezumatul complet pentru titlul dat.",
            "parameters": {
                "type": "object",
                "properties": {"title": {"type": "string", "description": "Titlul exact al cărții"}},
                "required": ["title"]
            }
        }
    }]

    system_prompt = (
        "RASPUNDE EXCLUSIV IN LIMBA ROMANA.\n"
        "Esti un bibliotecar AI. Primesti intrebari despre ce carti sa recomanzi in functie de teme si interese. "
        "Ai acces la un RAG context cu candidate (inclus). REGULI STRICTE:\n"
        "1) Alege UN SINGUR titlu din contextul primit (cel mai potrivit intrebarii).\n"
        "2) Apoi APELA OBLIGATORIU tool-ul get_summary_by_title CU titlul ales.\n"
        "3) NU intreba utilizatorul daca vrea rezumatul. NU cere permisiunea. Include rezumatul direct in raspuns.\n"
        "4) NU schimba titlul dupa ce l-ai ales, decat daca utilizatorul schimba explicit subiectul.\n"
        "5) Raspunsul final trebuie sa contina: o fraza scurta de recomandare + rezumatul returnat de tool, fara a cere confirmari.\n"
        "6) Evita romgleza: foloseste vocabular romanesc standard; pastreaza nume proprii in forma consacrata."
    )

    user_msg = f"Intrebare: {req.question}\n\nContext (carti candidate):\n{context_snippets}"

    try:
        first = OPENAI_CLIENT.chat.completions.create(
            model=OPENAI_MODEL,
            temperature=0.2,
            messages=[{"role": "system", "content": system_prompt},
                      {"role": "user", "content": user_msg}],
            tools=tools,
            tool_choice="auto",
        )
    except Exception as e:
        return ChatResponse(response=f"A aparut o eroare la model (prima etapa): {e}")

    msg = first.choices[0].message

    import json as _json
    selected_title = None
    tool_call_id = None
    if getattr(msg, "tool_calls", None) and len(msg.tool_calls) > 0:
        for call in msg.tool_calls:
            if call.function.name == "get_summary_by_title":
                tool_call_id = call.id
                try:
                    args = _json.loads(call.function.arguments or "{}")
                    selected_title = args.get("title")
                except Exception:
                    selected_title = None
                break

    if not selected_title:
        selected_title = candidate_titles[0] if candidate_titles else None

    summary = get_summary_by_title(selected_title, BOOKS) if selected_title else None
    tool_result = summary or "Rezumat indisponibil."

    reply_text = ""
    try:
        if tool_call_id:
            messages_for_second = [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_msg},
                msg,  
                {"role": "tool", "tool_call_id": tool_call_id, "content": tool_result},
            ]
            second = OPENAI_CLIENT.chat.completions.create(
                model=OPENAI_MODEL, temperature=0.2, messages=messages_for_second
            )
            reply_text = (second.choices[0].message.content or "").strip()
        else:
            if selected_title and summary:
                reply_text = f"Iti recomand «{selected_title}». Iata rezumatul pe scurt: {summary}"
            elif selected_title:
                reply_text = f"Iti recomand «{selected_title}». Rezumatul complet nu este disponibil momentan."
            else:
                return ChatResponse(response="Nu am putut alege un titlu relevant din context. Incearca sa reformulezi intrebarea.")
    except Exception as e:
        if selected_title and summary:
            reply_text = f"Iti recomand «{selected_title}». Iata rezumatul pe scurt: {summary}"
        elif selected_title:
            reply_text = f"Iti recomand «{selected_title}». Rezumatul complet nu este disponibil momentan."
        else:
            return ChatResponse(response=f"A aparut o eroare la model (a doua etapa): {e}")

    image_b64 = None
    if req.generate_image and selected_title:
        try:
            img = OPENAI_CLIENT.images.generate(
                model="gpt-image-1",
                prompt=f"Create a tasteful, minimalistic book cover-style illustration inspired by the themes of '{selected_title}'. No text.",
                size="1024x1024",
                n=1
            )
            image_b64 = img.data[0].b64_json
        except Exception:
            image_b64 = None

    return ChatResponse(
        response=reply_text,
        recommended_title=selected_title,
        summary=summary,
        image_b64=image_b64
    )

@app.post("/api/tts")
def tts_endpoint(text: str = Form(...)):
    """Text-to-Speech via OpenAI only"""
    text = (text or "").strip()
    if not text:
        return {"audio_b64": None, "mime": None, "error": "empty text"}

    is_prof, _, _ = check_profanity_api(text)
    if is_prof:
        return {"audio_b64": None, "mime": None, "error": "text flagged as profane"}

    try:
        with OPENAI_CLIENT.audio.speech.with_streaming_response.create(
            model=TTS_MODEL,  
            voice=TTS_VOICE,  
            input=text
        ) as response:
            tmp_path = tempfile.mktemp(suffix=".mp3")
            response.stream_to_file(tmp_path)

        with open(tmp_path, "rb") as f:
            b64 = base64.b64encode(f.read()).decode("utf-8")
        os.remove(tmp_path)
        return {"audio_b64": b64, "mime": "audio/mpeg"}
    except Exception as e:
        return {"audio_b64": None, "mime": None, "error": f"tts_failed: {e}"}



@app.post("/api/stt")
def stt_endpoint(audio: UploadFile = File(...), engine: str = Form("openai")):
    """Speech-to-Text: accepts uploaded audio and returns text."""
    if engine != "openai":
        return {"text": None, "error": "only openai STT supported in this build"}

    try:
        content = audio.file.read()
        try:
            res = OPENAI_CLIENT.audio.transcriptions.create(
                model=STT_MODEL_PRIMARY,
                file=(audio.filename or "audio.webm", content),
            )
            text = getattr(res, "text", None) or (res.get("text") if isinstance(res, dict) else None)
            if text:
                return {"text": text}
        except Exception:
            res = OPENAI_CLIENT.audio.transcriptions.create(
                model=STT_MODEL_FALLBACK,
                file=(audio.filename or "audio.webm", content),
            )
            text = getattr(res, "text", None) or (res.get("text") if isinstance(res, dict) else None)
            return {"text": text}
    except Exception as e:
        return {"text": None, "error": f"stt_failed: {e}"}
