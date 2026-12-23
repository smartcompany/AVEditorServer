"""Makes the AI narration voice samples the app plays on its voice picker.

Writes public/narration/samples/<voice>_<lang>.m4a (AAC 48 kbps) for every
voice in lib/narration.ts VOICES and the app's four languages; files already
there are kept. Paced under the TTS model's 10 requests a minute. Needs
GEMINI_API_KEY in .env.local and macOS afconvert. Run from server/:

    python3 -I scripts/narration/gen_samples.py
"""
import base64, json, os, subprocess, sys, tempfile, time, urllib.request, wave, io

MODEL = "gemini-3.8-flash-lite-tts"
VOICES = {
    "female_calm": "Vindemiatrix", "female_bright": "Zephyr",
    "female_warm": "Sulafat", "female_firm": "Kore",
    "male_calm": "Charon", "male_bright": "Puck",
    "male_warm": "Achird", "male_firm": "Alnilam",
}
SAMPLES = {
    "ko": "안녕하세요, 오늘의 이야기를 들려드릴게요.",
    "en": "Hi there, let me tell you today's story.",
    "ja": "こんにちは。今日のお話をお届けします。",
    "zh": "你好，让我来讲讲今天的故事。",
}

def key():
    for line in open(".env.local"):
        if line.startswith("GEMINI_API_KEY="):
            return line.split("=", 1)[1].strip().strip("\"'")
    sys.exit("GEMINI_API_KEY missing")

def speak(k, voice, text):
    body = {"contents": [{"parts": [{"text": text}]}], "generationConfig": {
        "responseModalities": ["AUDIO"],
        "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": voice}}}}}
    req = urllib.request.Request(
        f"https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent",
        data=json.dumps(body).encode(),
        headers={"x-goog-api-key": k, "content-type": "application/json"})
    d = json.load(urllib.request.urlopen(req, timeout=90))
    part = d["candidates"][0]["content"]["parts"][0]["inlineData"]
    audio = base64.b64decode(part["data"])
    if audio[:4] == b"RIFF":
        return audio
    out = io.BytesIO()
    with wave.open(out, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(24000); w.writeframes(audio)
    return out.getvalue()

def main():
    k = key()
    dest = os.path.join("public", "narration", "samples")
    os.makedirs(dest, exist_ok=True)
    for vid, name in VOICES.items():
        for lang, text in SAMPLES.items():
            out = os.path.join(dest, f"{vid}_{lang}.m4a")
            if os.path.exists(out):
                continue
            wav = speak(k, name, text)
            time.sleep(7)
            with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as f:
                f.write(wav)
            subprocess.run(["afconvert", "-f", "m4af", "-d", "aac", "-b", "48000", f.name, out], check=True)
            os.unlink(f.name)
            print(out, os.path.getsize(out))

main()
