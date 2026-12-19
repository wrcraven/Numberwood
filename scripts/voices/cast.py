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

`wpm` is the most words a minute the character may speak in the game: a take
that comes out faster is slowed (Rubber Band, pitch unchanged) to that pace,
never by more than `max_stretch`. The guide's pace follows the grade of the
question a line belongs to (younger children follow slower speech best, D46);
None is for lines every child hears.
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
        'wpm': {None: 135, 0: 120, 1: 124, 2: 130, 3: 136, 4: 142, 5: 148, 6: 152},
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
        'wpm': {None: 165},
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
        'wpm': {None: 160},
    },
    # THE HEDGEHOG (D69): quiet and watchful, notices what others miss (three-note chimes,
    # a carved mark); shy, never sure it is worth bothering you; a different register from
    # the two female voices and the inventor's baritone.
    'npc_hedgehog': {
        'design': ('A quiet, shy young man in his twenties, a cartoon hedgehog: a soft-spoken, gentle, calm '
                   'male voice in a low-medium register, a little husky. He speaks slowly and a little hesitantly, '
                   'thoughtful and kind, with small pauses as if listening for something far away.'),
        'ref_text': ('Oh, hello. I hope I am not bothering you. Do you hear that little chime? Three notes, '
                     'then nothing. I always seem to notice the small things.'),
        'seed': 8,
        'wpm': {None: 140},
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
        'wpm': {None: 150},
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
        'wpm': {None: 130},
    },
}

MAX_STRETCH = 1.2


def wpm(speaker: str, grade: int | None) -> int:
    table = CAST[speaker]['wpm']
    return table.get(grade, table[None])

# Lines acted again with fresh seeds after a listen-back found a word hard to
# make out (line text -> retake number). Only these lines are recorded again.
RETAKE: dict[str, int] = {
    'Thump... thump... Every few seconds, the whole wheel shudders.': 1,
    'The wheel turns smoothly with the stream. No more shudders.': 1,
}
