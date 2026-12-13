FROM python:3.11.14-slim-bookworm

# espeak-ng is GPL-3.0. Kokoro's English G2P path uses it through misaki.
# The package is installed here and is not vendored into the repository.
RUN apt-get update \
  && apt-get install -y --no-install-recommends espeak-ng \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .

ENV AGENT_PORT=7860
EXPOSE 7860
CMD ["python", "main.py"]
