"""
Design a character's voice from its written description (cast.py), so no real
person's voice is ever cloned. Qwen3-TTS VoiceDesign (Apache-2.0) reads the
character's reference line in the described voice, once per seed:
  QWEN_TTS_DESIGN=<dir> python scripts/voices/design.py npc_field_mouse 1 2 3 4
writes design_<speaker>_<seed>.wav to the current folder. Listen, copy the one
you like to scripts/voices/refs/<speaker>.flac (ffmpeg -i in.wav out.flac),
note its seed in cast.py, and run record.py.
Model: hf download Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign --revision 5ecdb67327fd37bb2e042aab12ff7391903235d3
"""
import os
import sys

import soundfile as sf
import torch

sys.path.insert(0, os.path.dirname(__file__))
from cast import CAST  # noqa: E402


def main() -> None:
    from qwen_tts import Qwen3TTSModel
    speaker, seeds = sys.argv[1], [int(s) for s in sys.argv[2:]] or [1, 2, 3, 4]
    c = CAST[speaker]
    torch.set_num_threads(os.cpu_count() or 4)
    model = Qwen3TTSModel.from_pretrained(os.environ.get('QWEN_TTS_DESIGN', 'Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign'),
                                          device_map='cpu', dtype=torch.float32)
    for seed in seeds:
        torch.manual_seed(seed)
        wavs, sr = model.generate_voice_design(text=c['ref_text'], instruct=c['design'], language='English')
        sf.write(f'design_{speaker}_{seed}.wav', wavs[0], sr)
        print(f'design_{speaker}_{seed}.wav', flush=True)


if __name__ == '__main__':
    main()
