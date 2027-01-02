"""Draws the pictures of tools/art/tokens.ts with an open image model on this computer: no account, no cost, and nothing leaves the machine.

art/tokens/drawings.json says how each one was made: `ref` (a square of a picture of the book, which is shown to the model as the hand to draw in,
or, for a Monster, the creature itself), `prompt`, and `seed`. To draw one again, change its prompt or its seed.

    python -m venv venv && venv/bin/pip install torch --index-url https://download.pytorch.org/whl/cpu && venv/bin/pip install diffusers transformers accelerate pillow
    venv/bin/python -c "from huggingface_hub import snapshot_download; snapshot_download('black-forest-labs/FLUX.2-klein-4B', local_dir='model', ignore_patterns=['flux-2-klein-4b.safetensors'])"
    node tools/art/refs.ts refs                               the references, 512 px each
    venv/bin/python tools/art/draw.py refs out [file ...]     draws what is not in out/ yet
    node tools/art/drawn.ts out/<file>.png                    keeps its ink as art/tokens/<file>.png

The model is FLUX.2 klein 4B (Apache 2.0): 15 GB on disk, 9 GB of memory, and 30 to 60 seconds for a picture on four cores. Look at each picture
before it goes in, and give it its crop in tokens.ts."""
import gc, json, sys, time
from pathlib import Path

SIDE = 512

# The parts that most prompts share. A prompt in drawings.json names them in braces.
PARTS = {
    'HAND': 'in exactly the same hand as the reference picture: rough, scratchy dip-pen strokes, broken contour lines, large areas of solid black shadow, bare white paper, a grim old fantasy gamebook look',
    'HAND2': 'in exactly the same hand as the reference picture: rough, scratchy dip-pen strokes, large areas of solid black shadow, bare white paper, a grim old fantasy gamebook look',
    'OTHER': 'A new ink drawing by the same artist, {HAND2}. It shows another of the same kind as in the reference,',
    'HEAD': 'A portrait of the head and shoulders: the whole head, with everything on it, is large, stands in the middle of the picture, and is completely inside it with white space on every side; the shoulders fade out in loose pen strokes before the lower edge.',
    'WHOLE': 'It is seen whole and large, in the middle of the picture, nothing cut off, with white space on every side.',
    'NEW': 'A new ink drawing by the same artist, {HAND}. Take only the drawing hand from the reference, not its subject. Subject:',
    'BUST': 'is large, stands in the middle of the picture, and is completely inside it with white space on every side; the chest fades out in loose pen strokes before the lower edge.',
    'FADE': 'stands large in the middle of the picture and is completely inside it, with white space on every side; the neck and shoulders fade out in loose, ragged pen strokes before the lower edge.',
    'THING': 'One single object, seen whole, large, in the middle of the picture, with white space on every side.',
    'AGAIN': 'Redraw the creature of the reference picture as a finished portrait by the same artist: rough, scratchy dip-pen strokes, crisp broken contour lines, large areas of solid black shadow, bare white paper, a grim old fantasy gamebook look.',
    'ALONE': 'It is large, stands in the middle of the picture, and is completely inside it, nothing cut off, with white space on every side; whatever is below the shoulders fades out in loose, ragged pen strokes before the lower edge. The scenery of the reference is left out.',
    'END': 'Plain empty white background. Black ink only: no colour, no grey tones, no frame, no text.',
}


def prompt(text):
    for _ in range(2):
        for k, v in PARTS.items():
            text = text.replace('{%s}' % k, v)
    return text


if __name__ == '__main__':
    import torch
    from diffusers import Flux2KleinPipeline
    from PIL import Image
    refs, out, only = Path(sys.argv[1]), Path(sys.argv[2]), set(sys.argv[3:])
    out.mkdir(exist_ok=True)
    rows = json.loads((Path(__file__).parents[2] / 'art/tokens/drawings.json').read_text())
    rows = [d for d in rows if (not only or d['file'] in only) and not (out / f"{d['file']}.png").exists()]
    load = lambda **k: Flux2KleinPipeline.from_pretrained('model', torch_dtype=torch.bfloat16, local_files_only=True, **k)
    with torch.inference_mode():
        # All the words first: the reader of the words and the drawer do not fit into 16 GB of memory together.
        pipe = load(transformer=None, vae=None)
        words = [pipe.encode_prompt(prompt(d['prompt']), max_sequence_length=256)[0].clone() for d in rows]
        del pipe
        gc.collect()
        pipe = load(text_encoder=None, tokenizer=None)
        for d, w in zip(rows, words):
            t = time.time()
            im = pipe(image=[Image.open(refs / f"{d['ref'].replace('/', '-')}.png").convert('RGB').resize((384, 384), Image.LANCZOS)], prompt_embeds=w, height=SIDE, width=SIDE, num_inference_steps=4, guidance_scale=1.0, generator=torch.Generator().manual_seed(d['seed'])).images[0]
            im.save(out / f"{d['file']}.png")
            print(d['file'], round(time.time() - t), 's', flush=True)
