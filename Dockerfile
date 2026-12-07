FROM node:22-bookworm-slim

ENV NODE_ENV=production \
    PYTHONUNBUFFERED=1 \
    FITPULSE_BIOMETRIC_PYTHON=/opt/venv/bin/python \
    FITPULSE_TESSERACT_EXE=/usr/bin/tesseract

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    python3 \
    python3-venv \
    tesseract-ocr \
    libgl1 \
    libglib2.0-0 \
    libsm6 \
    libxext6 \
    libxrender1 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY server/biometrics/requirements.txt ./server/biometrics/requirements.txt
RUN python3 -m venv /opt/venv \
    && /opt/venv/bin/pip install --no-cache-dir -r server/biometrics/requirements.txt

COPY . .

RUN mkdir -p server/biometrics/models \
    && curl -fL --retry 3 \
       https://github.com/opencv/opencv_zoo/raw/refs/heads/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx \
       -o server/biometrics/models/face_detection_yunet_2023mar.onnx \
    && curl -fL --retry 3 \
       https://github.com/opencv/opencv_zoo/raw/refs/heads/main/models/face_recognition_sface/face_recognition_sface_2021dec.onnx \
       -o server/biometrics/models/face_recognition_sface_2021dec.onnx

EXPOSE 10000

CMD ["node", "server/server.js"]
