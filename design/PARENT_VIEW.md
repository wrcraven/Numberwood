# The parent view: research and design brief (D95, D96)

The parent view is the page a grown-up opens from Settings, "Progress (for grown-ups)". It is local, unlocked by design (QUALITY_AND_SAFETY), shows no grade, and is built fresh from the learning records each time. This brief records what the research says a family-facing progress view should do, and how each finding shows up on the page.

## What the research says

1. **Caregivers want evidence they can act on, not meters.** In co-design sessions with caregivers and middle-school students around a maths tutor, caregivers struggled to interpret skill meters, "particularly what partial mastery signifies"; the authors recommend showing mastery as concrete remaining steps, translating errors and hint use into plain-language guidance tied to the problem, and prompts that ask the child to explain ("Walk me through it", "What did you do first?"). Students wanted a say in when grown-ups step in, and to know what grown-ups see. (Borchers, Yan, Peng, Lawrence, Aleven, "Family-Facing Learning Analytics in AI-Supported Math Homework: Between Visibility and Agency", arXiv 2612.14109, 2026; qualitative, small sample.)
2. **How a grown-up helps matters more than how much.** Children of maths-anxious parents learned less maths over the school year, and grew more anxious, but only when those parents helped with homework often (Maloney, Ramirez, Gunderson, Levine, Beilock, *Psychological Science* 26(9), 2015; 400+ first and second graders; observational). "We can't just tell parents 'Get involved.'" So the page should never push grown-ups to teach or drill.
3. **Short, structured, story-like maths together works, especially for anxious parents.** A randomised field study gave 587 first graders' families short numerical story problems in an app; frequent shared use raised year-end maths achievement by about three months versus a reading control, most for children of maths-anxious parents (Berkowitz et al., *Science* 350, 2015; follow-up: the gap closed through grade 3). So the page offers five-minute everyday ideas, not worksheets.
4. **Praise the process.** Parents' praise for effort and strategy ("you tried another way") at ages 1 to 3 predicted children's belief that abilities grow and their stance towards challenge five years later; praise for the person ("you're so smart") did not (Gunderson et al., *Child Development* 84(5), 2013; observational). So the page shows the moments worth praising, with words to use.
5. **Small, concrete, timely nudges beat general encouragement.** In a randomised trial with 758 low-income preschool families, a growth-mindset message and a maths kit alone did not raise parent maths engagement; an app and present-bias text nudges did, modestly (Mayer et al., MPACT, BFI working paper 2023-48). Engagement with home programmes fades over months (About TIME trial: -54% by month 3). So the page leads with one small thing to do, not a long report.
6. **Simple first.** Dashboard reviews stress that what is shown must be interpretable and actionable for the person reading it (Bodily & Verbert 2017; Schwendimann et al. 2017, as cited by Borchers et al.). For a busy grown-up that means the one useful thing first and detail on request.

What we do not take: caregivers also asked for a grade-level benchmark ("an 8th grade level understanding"). This game shows no grade and makes no grade-level claim (LEARNING_ENGINE, D70), so skills are named by what the child can do instead.

## How the page uses it

| Finding | On the page |
|---|---|
| 1, 6 | "At a glance" first: one sentence and four numbers; everything else below it or folded away. |
| 1 | Each skill card says what is still missing for "Looks secure" in concrete steps ("4 more first tries, on another day, in 1 more place"), not a bar. |
| 1, 3, 5 | "Try together this week": at most 3 skills, each with a five-minute everyday idea and one question that asks the child to explain. |
| 1 | Slips are quoted as the game said them to the child, with the place. |
| 4 | "Worth noticing": the moments that show effort and strategy (kept going after a wrong answer, used a hint and then solved it, a first go at a new skill), with words to say. |
| 2 | "If maths isn't your favourite": you do not need to teach; ask, listen, keep it short and light; avoid "I'm not a maths person". |
| 1 | A line saying the child can open this page too, and that it shows only their puzzles. |
| 5 | No streaks, no reminders, nothing that nags; "a good time for another go" is a suggestion. |

Content: `src/content/parentGuide.ts` (one idea and one question per skill; checked by a unit test that every skill a puzzle can practise has one).
