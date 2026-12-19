"""
Who speaks in the game and what they sound like (D67).

Each character's voice was DESIGNED, not cloned: Qwen3-TTS VoiceDesign
(Apache-2.0) made it from the written description below, reading the reference
line. That take is kept in refs/<speaker>.flac and every line of the character
is then acted in that same voice by Qwen3-TTS Base, so the voice stays the
same from line to line while the reading follows the meaning of each line
(questions rise, jokes land, excitement speeds up). No real person's voice is
used or imitated. Voices imply genders the canon may leave open.

To re-cast a character: change `design`, run design.py, listen, copy the take
you like to refs/<speaker>.flac, and run record.py (every line of that
character is recorded again, because the reference is part of each recipe).

Pace (D89, replacing the words-a-minute caps of D46/D67, which slowed takes by
stretching every sound): `rate` is the character's articulation rate, in
syllables a second while speaking (phrasing.articulation_rate): a take that
speaks slower is brought up to it (pitch unchanged), a faster one is left
alone. `pause` scales the punctuation pauses of phrasing.PAUSE. The guide's
words keep one natural speed; for the youngest grades her pauses grow instead
(phrasing.narrator_pause_scale), which is how a good reader slows down for a
small child.
"""

CAST: dict[str, dict] = {
    # THE GUIDE: a patient grown-up sitting beside you; never gives answers away,
    # never sounds disappointed; room to think after every idea.
    'narrator': {
        'design': ('A warm, kind woman in her thirties with a clear, gentle American voice, reading a picture '
                   'book aloud to a five-year-old. Unhurried and soothing, with a soft smile in her voice, '
                   'bright clear diction, and natural pauses to let the child think.'),
        'ref_text': ('Welcome to the woodland, little explorer. The old crossing is broken, and the stream is far '
                     'too wide to jump. Shall we see what we can build together?'),
        'seed': 3,
        'rate': 3.7, 'pause': 1.0,
    },
    # THE INVENTOR (beaver): delighted, builds before he understands, jokes first;
    # his ideas run away with him; a dry, deadpan beat before a joke.
    'npc_inventor': {
        'design': ('A cheerful, slightly scatterbrained middle-aged man, a cartoon beaver inventor. A warm, '
                   'medium-low baritone American voice, bright and quick with playful enthusiasm, words tumbling '
                   'out as his ideas run away with him, and a dry, deadpan wit for his jokes.'),
        'ref_text': ('Oh! A new neighbor. Perfect timing, I need a fresh pair of eyes. My plank-launcher would '
                     'fling them across, but it keeps flinging them into the stream!'),
        'seed': 3,
        'rate': 4.0, 'pause': 0.85,
    },
    # THE FIELD MOUSE: breathless curiosity, quick bursts, stops to listen,
    # confident wrong conclusions said with total seriousness.
    'npc_field_mouse': {
        'design': ('A small, curious field mouse character: a light, bright, youthful female voice, a little '
                   'higher than an adult woman\'s but soft and sweet, never shrill or squeaky. Breathless and '
                   'excited, speaking in quick little bursts, then pausing to listen. Eager and very earnest, '
                   'like a gentle cartoon animal in a children\'s show.'),
        'ref_text': ('Listen... do you hear that? Thump. Thump. That is my thrum! I have written it down in my '
                     'notebook, every single one.'),
        'seed': 3,
        'rate': 3.9, 'pause': 0.85,
    },
    # THE HEDGEHOG (D69, re-cast D89): quiet and watchful, notices what others miss (three-note chimes,
    # a carved mark); shy, never sure it is worth bothering you, then lights up when he shares what he
    # heard. The first voice (a husky, slow, hesitant man, about 120 Hz) was heard as robotic: rough
    # and breathy (harmonics-to-noise about 12 dB in the game's lines) and dragged. Now a young man's
    # warm, clear voice (seed 1 of 3: reference median pitch 171 Hz, harmonics-to-noise 15.2 dB, a
    # livelier melody of about 15 semitones; lines about 150 Hz), calmer and lower than the bouncy
    # inventor, at a natural conversational pace. Seed 2 was brighter but drifted in pitch from line to line.
    'npc_hedgehog': {
        'design': ('A kind, softly spoken young man in his early twenties, voicing a shy cartoon hedgehog in a family animated '
                   'movie. A warm, clear, light baritone with a friendly, natural, conversational delivery and gentle '
                   'enthusiasm when he notices something. Expressive, relaxed and sincere.'),
        'ref_text': ('Oh, hello. I hope I am not bothering you. Do you hear that little chime? Three notes, '
                     'then nothing. I always seem to notice the small things.'),
        'seed': 1,
        'rate': 3.8, 'pause': 1.0,
    },
    # THE CROW (chapter 2): collects oddments and builds grand theories, loves her favourite
    # explanation (the secret orchestra) a little too much; theatrical, never mean. An older,
    # raspier alto, unlike the narrator's and the mouse's lighter voices.
    'npc_crow': {
        'design': ('A woman in her sixties with a deep, husky, low alto voice, a cartoon crow who adores her '
                   'own theories. Slow, rich and dramatic, very sure of herself, savouring every word like a '
                   'storyteller, with a gravelly, throaty texture. Low-pitched and calm, never shrill.'),
        'ref_text': ('Ah, you hear it too! A secret orchestra, right here in the meadow. I have not seen the '
                     'conductor yet, but mark my words, there is always a conductor.'),
        'seed': 2,
        'rate': 3.6, 'pause': 1.1,
    },
    # THE OLD TURTLE (chapter 5, D85; seed 2 of 6: median pitch about 93 Hz, the lowest voice): the woods' oldest resident, who farmed the old
    # fields when young; knows a great deal and says plainly when he does not know.
    # Slow and warm; older and lower than the hedgehog, gentler than the inventor.
    'npc_turtle': {
        'design': ('A very old, kind man in his eighties, a cartoon turtle who has seen many seasons. A warm, '
                   'deep, slightly creaky and gravelly male voice, slow and unhurried, gentle and wise, with a '
                   'quiet chuckle in it. He takes his time and is happy to say when he does not know something.'),
        'ref_text': ('Hello there, young one. I farmed these old fields when my shell was still shiny. '
                     'Some things I remember. Some things, I am afraid, I never knew.'),
        'seed': 2,
        'rate': 3.3, 'pause': 1.25,
    },
}



def pause_scale(speaker: str, grade: int | None) -> float:
    """How long this line's pauses run (the guide's grow for the youngest grades)."""
    from phrasing import narrator_pause_scale
    return CAST[speaker]['pause'] * (narrator_pause_scale(grade) if speaker == 'narrator' else 1.0)

# Lines acted again with fresh seeds after a listen-back found a word hard to
# make out (line text -> retake number). Only these lines are recorded again.
RETAKE: dict[str, int] = {
    'Thump... thump... Every few seconds, the whole wheel shudders.': 1,
    'The wheel turns smoothly with the stream. No more shudders.': 1,
}
