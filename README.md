# Smart Librarian — Backend (FastAPI)

## Setup
```bash
docker compose build
$env:OPENAI_API_KEY="sk-..."; #PowerShell
docker compose up

```
API-ul va rula pe http://localhost:8000
Frontendul pe http://localhost:5173

## Endpoints
- `GET /api/health` — stare
- `GET /api/books` — lista carti
- `POST /api/chat` — body: `{ "question": "text", "generate_image": true|false }`
  - raspunde cu: `response`, `recommended_title`, `summary`, `image_b64` (daca e ceruta)
