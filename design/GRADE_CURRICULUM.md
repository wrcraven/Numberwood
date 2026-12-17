# Grade-by-grade questions (K–6)

Every maths job in the chapter now has one question written for each starting grade, kindergarten to grade 6. The job, its numbers, its world outcome and its reward never change; only the question, its picture, its hints, its worked solution and its feedback do. The grade a child (or a grown-up) picks sets where they start; their own answers then move them a grade up or down. Code: `src/domain/learning/sliceVariants.ts` (questions), `src/domain/learning/challenge.ts` (`workingGrade`, review), `src/domain/learning/explainer.ts` (animated explainers).

## What the research says, and how the questions use it

| Finding | Source | In the game |
|---|---|---|
| Teach the grade's core work in a coherent progression: counting and cardinality (K); addition and subtraction strategies within 20 (1); place value, adding within 100, and equal groups, arrays and skip-counting as the base for multiplication (2); multiplication, division, unit fractions and area (3); fraction equivalence and a fraction times a whole number (4); adding and subtracting fractions, multiplication as scaling, decimals (5); ratios, rates, percents, and expressions and equations (6). | Common Core State Standards for Mathematics, critical areas per grade | One question per grade per job, each tagged with the standard it practises (`standard` on every question). |
| Use a well-chosen set of concrete and semi-concrete representations, linked to symbols. | IES practice guide *Assisting Students Struggling with Mathematics* (WWC 2021-006), recommendation 3 | Tiles, jars and dial marks (concrete) for K–3; tape diagrams / bar models for grades 2–6; the symbols are written beside the picture. |
| Use the number line to build understanding of grade-level work. | Same guide, recommendation 4 | Grade 2 skip-counts the deck's columns and the dial's sections as jumps on a number line (new `line` picture). |
| Teach word problems deliberately, by their structure (rated strong evidence). | Same guide, recommendation 5 | Each word problem names its structure in its hints: take-from (grade 1), two steps (grade 2), equal groups / missing factor (grade 3), "times as much" comparison with a bar model (grade 5), part-to-part ratio and rate (grade 6). |
| Systematic instruction with clear, precise maths words; worked examples and hints that model a strategy (both rated strong evidence). | Same guide, recommendations 1 and 2 | Hints model a strategy, not just the answer (doubles, count on, count back, skip-count, think-multiplication, multiply top and bottom, unit rate "for 1"); the worked solution shows every step and checks it (e.g. "8 is twice 4, and 4 + 8 = 12"). Words used: area, square units, factor, equivalent, twelfths, unit rate, percent. |
| Interleaving practice of different problem kinds over time beats blocked practice on a delayed test (d = 0.83 in a randomized trial of 787 grade 7 students). | Rohrer, Dedrick, Hartwig & Cheung (2020), reviewed by the What Works Clearinghouse (meets standards without reservations) | The regulator's dial is asked on every draw: every third draw asks the grade below's question as a spaced review. Reviews never move the child's grade. |
| Timed activities can build fluency. | Same IES guide, recommendation 6 | Not used: the project rules forbid speed-based progression. |
| Misconceptions are worth naming kindly and specifically. | Common practice in the progressions; LEARNING_ENGINE.md | Each question lists the likely wrong answers (area vs perimeter, adding the sides, numerators read as amounts, 25 × 12 for 0.25 × 12, the rate turned upside down, stopping after step one) with a sentence that says what that answer is and where to look. |

## The questions

The deck (2 rows of 6 tiles; 12 units of stabilizer energy shared 1:2 between channels A and B):

| Grade | Question | Answer | Standard |
|---|---|---|---|
| K | Count the deck tiles. | 12 | K.CC.B.5 |
| 1 | 6 + 6 = ? (a doubles fact) | 12 | 1.OA.C.6 |
| 2 | 6 columns of 2 tiles: skip-count by 2s on the number line. | 12 | 2.OA.C.4 |
| 3 | The deck is 2 tiles wide and 6 long. What is its area in square tiles? | 12 | 3.MD.C.7 |
| 4 | A takes 1/3 of the 12 units, B takes 2/3. How many each? | 4 and 8 | 4.NF.B.4 |
| 5 | B needs twice as much as A; together 12. How many each? (bar model) | 4 and 8 | 5.NF.B.5 |
| 6 | Split 12 units in a 1:2 ratio. (Switch: x + 2x = 12, find x.) | 4 and 8 (x = 4) | 6.RP.A.3 (6.EE.B.7) |

The water wheel (12 units of water shared equally among 3 gardens):

| Grade | Question | Answer | Standard |
|---|---|---|---|
| K | Count all the water jars (3 groups of 4). | 12 | K.CC.B.5 |
| 1 | Each garden needs 4: 4 + 4 + 4 = ? | 12 | 1.OA.A.2 |
| 2 | Gardens 1 and 2 got 4 each. How many are left for garden 3? (two steps) | 4 | 2.OA.A.1 |
| 3 | 12 ÷ 3 = ? (think 3 × ? = 12) | 4 | 3.OA.A.2 |
| 4 | 1/3 = ?/12 | 4 | 4.NF.A.1 |
| 5 | Gardens 1 and 2 get 1/3 each. What fraction is left, and how many units? | 1/3 and 4 | 5.NF.A.2 |
| 6 | 12 units for 3 gardens: the unit rate in units per garden. (Switch: 1:1:1 shares.) | 4 | 6.RP.A.2 |

The regulator's dial (12 marks in 4 sections of 3; one turn lets out one section):

| Grade | Question | Answer | Standard |
|---|---|---|---|
| K | Count all the marks. | 12 | K.CC.B.5 |
| 1 | A full dial has 12 lit marks; one turn lets out 3. 12 − 3 = ? | 9 | 1.OA.A.1 |
| 2 | 3 + 3 + 3 + 3 = ? Jump by 3s on the number line. | 12 | 2.OA.C.4 |
| 3 | 4 × ? = 12. How many marks in one section? | 3 | 3.OA.A.4 |
| 4 | 1/4 = ?/12 | 3 | 4.NF.A.1 |
| 5 | 0.25 × 12 = ? | 3 | 5.NBT.B.7 |
| 6 | 25% of 12 | 3 | 6.RP.A.3.C |

Equivalent answers count: 4/12 is accepted for 1/3. A fraction box gets a full keyboard (it needs the slash); whole-number boxes get the number pad.

## Adapting from the starting grade (v2)

- Start at the grade given (or grade 1 for "Not sure").
- At the working grade: 2 first-try errors in the last 3 first answers step down one grade; 2 solves first try without any help step up one grade. Each step starts a fresh count, so a child can climb back after a step down. One error never moves anyone.
- Evidence from every job counts (the grade follows the child, not the job). Only questions written for the working grade count; spaced reviews from the grade below do not.
- "Ask me a different question" tries a same-grade alternative first (grade 6 deck: the equation; grade 6 wheel: 1:1:1 shares), then the grade below.
- Records from before this change carry no grade and are ignored. A question left open from before is dropped on load and the next visit asks the child's grade's question (the save is kept).
- Same world outcome, energy and XP at every grade, with or without help.

## Not yet done

- Educator review of the wording and grade placement (LEARNING_ENGINE.md asks for a curriculum lead before release).
- Mastery and review scheduling over days (the 1, 3, 7, 14, 30 day plan) and the private progress view.
- Questions are fixed by the world's numbers (12 tiles, 12 units); later chapters can vary the numbers per grade (bigger numbers within 100 for grade 2, multi-digit for grade 4).

## Sources

- Common Core State Standards for Mathematics (2010), grade-level introductions and critical areas; Grade 6 text as published by the Oregon Department of Education: https://www.oregon.gov/ode/educator-resources/standards/mathematics/Documents/ccssm6.pdf
- Fuchs, L. S., Newman-Gonchar, R., et al. (2021). *Assisting Students Struggling with Mathematics: Intervention in the Elementary Grades* (WWC 2021006). Institute of Education Sciences: https://ies.ed.gov/ncee/WWC/Docs/PracticeGuide/WWC2021006-Math-PG.pdf
- Rohrer, D., Dedrick, R. F., Hartwig, M. K., & Cheung, C.-N. (2020). A randomized controlled trial of interleaved mathematics practice. *Journal of Educational Psychology*, 112(1), 40–52; WWC review: https://ies.ed.gov/ncee/WWC/Study/88770
