# Docker Deployment & Media/Model Storage Guide

AxiomBoard stores **all pasted or uploaded non-text assets** — images, screenshots, videos, PDF page renders, saved simulation models, and arbitrary file attachments — as **original files with their original filenames** on disk.

---

## 1. Quick Start with Docker Compose

```bash
docker compose up --build -d
```

Open **http://localhost:3000** (or `http://<your-lan-ip>:3000` on your phone/tablet).

---

## 2. Setting the Storage Location in Docker

In `docker-compose.yml`, two environment variables and volume mounts control where data is stored:

| Environment Variable | Container Path (Default) | Purpose |
| --- | --- | --- |
| `MEDIA_STORAGE_DIR` | `/data/media` | Default folder for pasted images, videos, saved simulation models, and attachments (stored with original filenames). |
| `DATA_DIR` | `/data/db` | SQLite database (`axiomboard.db`) for accounts, sessions, notebooks, and file metadata. |

### Mounting a Custom Host Folder

Edit `docker-compose.yml` to point `/data/media` to any folder on your host machine:

```yaml
services:
  axiomboard:
    build: .
    ports:
      - "3000:3000"
    environment:
      - DATA_DIR=/data/db
      - MEDIA_STORAGE_DIR=/data/media
    volumes:
      - ./docker-data/db:/data/db
      # Windows example:   - D:/TeachingAssets:/data/media
      # Linux/macOS:       - /home/you/teaching-assets:/data/media
      - /path/to/your/media-folder:/data/media
```

Or with `docker run`:

```bash
docker build -t axiomboard .
docker run -d --name axiomboard \
  -p 3000:3000 \
  -e DATA_DIR=/data/db \
  -e MEDIA_STORAGE_DIR=/data/media \
  -v /path/to/db:/data/db \
  -v /path/to/your/media-folder:/data/media \
  axiomboard
```

---

## 3. Choosing a Custom Filesystem Location Per User (In-App)

Users can also override the default storage folder at any time inside the app:

1. Click the **Folder Settings** icon (`FolderCog`) in the top toolbar.
2. Enter any writable filesystem path (for example `D:\LectureMedia` on native Windows, or `/data/media/physics-101` inside a Docker container).
3. Click **Save** — AxiomBoard verifies write access and saves all subsequent pasted images, videos, models, and attachments to that directory with their **original filenames**.
4. Leave the field blank and click **Reset** to return to the internal / Docker `MEDIA_STORAGE_DIR` default.

> **Filename Preservation:** When you paste or upload `pendulum_demo.mp4` or `circuit_diagram.png`, AxiomBoard stores the exact raw bytes as `pendulum_demo.mp4` / `circuit_diagram.png`. If a file with the exact same name already exists in that directory, a safe suffix such as `circuit_diagram (1).png` is used so nothing is overwritten.

---

## 4. Optional AI Vision OCR for Handwritten Ink-to-LaTeX

AxiomBoard includes a built-in **Offline Geometric + STEM Recognizer** out of the box (no external API keys required). If you also want cloud or local multimodal AI transcription for arbitrary messy handwriting, set any one of the following environment variables in Docker Compose or your shell:

- `GEMINI_API_KEY` (optional `GEMINI_VISION_MODEL`, defaults to `gemini-2.5-flash`)
- `OPENAI_API_KEY` (optional `OPENAI_VISION_MODEL`, defaults to `gpt-4o-mini`)
- `OLLAMA_URL` (e.g. `http://host.docker.internal:11434`, optional `OLLAMA_VISION_MODEL`, defaults to `llama3.2-vision`)
- `MATHPIX_APP_ID` + `MATHPIX_APP_KEY`
