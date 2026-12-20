/**
 * For the parent view (D96, design/PARENT_VIEW.md): per skill, what it means
 * in everyday words, a five-minute idea to try together with things already
 * at home, and one question that asks the child to explain (not a quiz).
 * Written so a grown-up who dislikes maths can do it without teaching.
 */
import type { SliceSkillId } from '../domain/learning/sliceVariants.ts';

export interface SkillGuide {
  /** a short everyday name for the skill */
  readonly name: string;
  /** what the skill looks like in everyday terms */
  readonly means: string;
  /** a short activity with things at home: no worksheet, no timer */
  readonly tryThis: string;
  /** one open question that asks the child to explain their thinking */
  readonly ask: string;
}

export const PARENT_GUIDE: Readonly<Record<SliceSkillId, SkillGuide>> = {
  count_objects: {
    name: 'Counting objects',
    means: 'Counting a group of things once each, and knowing the last number said is how many there are.',
    tryThis: 'Lay out up to 20 spoons, buttons or toy cars. Take turns counting them, touching each one. Then mix them up and ask if there are still the same number.',
    ask: 'How did you make sure you didn\'t count one twice?',
  },
  add_within_20: {
    name: 'Adding small numbers',
    means: 'Putting two small amounts together, often using doubles (6 + 6) or making a 10.',
    tryThis: 'Roll two dice (or hold up fingers) and find the total together. Look out for doubles and say them aloud: "double 4 is 8".',
    ask: 'Did you count every one, or was there a quicker way?',
  },
  add_within_100: {
    name: 'Adding bigger numbers',
    means: 'Adding bigger numbers by thinking in tens and ones.',
    tryThis: 'At the shop or with a menu, add the prices of two things in whole numbers. Talk about adding the tens first, then the ones.',
    ask: 'Which part did you add first, and why?',
  },
  subtract_within_20: {
    name: 'Taking away',
    means: 'Taking away, or finding how many more one amount has than another.',
    tryThis: 'Put 15 grapes or crackers on a plate. Each eat a few and work out how many are left before counting to check.',
    ask: 'How did you work out what was left without counting them all again?',
  },
  equal_groups: {
    name: 'Equal groups and skip-counting',
    means: 'Seeing equal groups (3 bags of 4) and counting them by 2s, 3s, 4s or 5s.',
    tryThis: 'Count socks in pairs, or shoes by 2s, or fingers on hands by 5s. Try skip-counting together while setting the table.',
    ask: 'Why does counting in 4s give the same answer as counting in 1s?',
  },
  two_step_problem: {
    name: 'Two-step word problems',
    means: 'A word problem that needs two steps, like adding and then taking away.',
    tryThis: 'Make up a two-step story about your day: "We had 12 eggs, used 3 for breakfast and 4 for a cake. How many now?" Let them make one up for you.',
    ask: 'What did you need to find out first?',
  },
  area_rect: {
    name: 'Area (covering with squares)',
    means: 'How much flat space a rectangle covers, counted in squares: rows times how many in a row.',
    tryThis: 'Find a tiled floor, a chocolate bar or a muffin tin. Count the rows and how many in each row, then check by counting all of them.',
    ask: 'Is there a faster way than counting every square?',
  },
  perimeter_rect: {
    name: 'Perimeter (the distance around)',
    means: 'The distance all the way around the edge of a shape.',
    tryThis: 'Walk heel-to-toe around a rug or a table and count your steps. Then guess how many steps around a bigger one before trying it.',
    ask: 'How is going around the edge different from covering the inside?',
  },
  volume_rect: {
    name: 'Volume (filling with cubes)',
    means: 'How much space a box takes up, counted in cubes: layers of rows.',
    tryThis: 'Build a box shape from building bricks, sugar cubes or dice. Count one layer, then how many layers, and how many cubes in all.',
    ask: 'If you add one more layer, how many more cubes do you need?',
  },
  divide_equal: {
    name: 'Sharing equally',
    means: 'Sharing a total equally into groups, or finding how many groups fit.',
    tryThis: 'Share out 12 or 24 small snacks equally between 2, 3 or 4 people. Then try a number that doesn\'t share fairly and talk about the leftovers.',
    ask: 'How did you know everyone got the same?',
  },
  fraction_unit: {
    name: 'One part of a whole (fractions)',
    means: 'One equal part of a whole, like one third: 1 of 3 equal parts.',
    tryThis: 'Fold a piece of paper or cut a sandwich into 2, 3 or 4 equal parts. Name one part ("one quarter") and check the parts really are equal.',
    ask: 'What makes it a third and not just a piece?',
  },
  fraction_equivalence: {
    name: 'Fractions that are equal',
    means: 'Different fractions that name the same amount, like 1/3 and 4/12.',
    tryThis: 'Cut a pizza or a paper circle into quarters, then cut each quarter in half. How many eighths make a half?',
    ask: 'How can two different fractions be the same amount?',
  },
  fraction_of_quantity: {
    name: 'A fraction of a group',
    means: 'Finding part of a group, like one third of 12 sweets.',
    tryThis: 'With 12 coins or crayons, find a half, a third and a quarter of them by sharing into equal groups.',
    ask: 'What did you divide by, and why that number?',
  },
  fraction_add_sub: {
    name: 'Adding and taking away fractions',
    means: 'Adding and taking away parts of a whole, like what fraction is left after 1/3 is used.',
    tryThis: 'Cut a cake or a paper strip into 4 equal parts. Eat (or tear off) one part: what fraction is left? Then another?',
    ask: 'Why does the bottom number stay the same when you take some away?',
  },
  multiplicative_compare: {
    name: '"Times as much"',
    means: '"Times as much": one amount is 2 or 3 times another, often shown with bars.',
    tryThis: 'Compare two piles of blocks: make one pile 3 times as tall as the other. Draw it as two bars together.',
    ask: 'Can you draw it as bars and show me where the times comes in?',
  },
  decimal_operations: {
    name: 'Decimals',
    means: 'Working with tenths and hundredths, like 0.25 of 12.',
    tryThis: 'Use coins: a quarter is 0.25 of a dollar. How many quarters make 1? What is 0.25 of 12 dollars?',
    ask: 'How did you think about 0.25 to make it easier?',
  },
  ratio_share: {
    name: 'Sharing in a ratio',
    means: 'Sharing in a ratio, like 1 part to 2 parts, so one share is twice the other.',
    tryThis: 'Mix a drink or paint at 1 cup to 2 cups. If you use 12 cups in all, how many of each? Draw the parts as boxes.',
    ask: 'How many parts are there in all, and how big is one part?',
  },
  unit_rate: {
    name: 'How much for one (unit rate)',
    means: 'How much for one: per step, per minute or per item.',
    tryThis: 'At the shop compare two pack sizes: which costs less for one? Or work out how far you walk in one minute.',
    ask: 'Why does finding "for one" help you compare?',
  },
  percent_of_quantity: {
    name: 'Percentages',
    means: 'Percent means "out of 100": 25% is a quarter.',
    tryThis: 'Spot percentages on labels or sale signs. Work out 50% and 25% of a round price together.',
    ask: 'How is 25% like a quarter?',
  },
  missing_value: {
    name: 'Finding a missing number',
    means: 'Finding the missing number in a fact, like 4 × ? = 12 or 7 + ? = 10.',
    tryThis: 'Hide some coins under a cup: "There are 10 in all and I can see 7. How many are hiding?" Swap roles.',
    ask: 'How did you work out the hidden number?',
  },
  one_step_equation: {
    name: 'Solving for an unknown',
    means: 'Finding an unknown number in an equation, like x + 2x = 12.',
    tryThis: 'Play "I\'m thinking of a number": "I double it and add the number again and get 12." Take turns making up puzzles.',
    ask: 'How did you undo what was done to the number?',
  },
  factors_multiples: {
    name: 'Multiples',
    means: 'Multiples of a number (3, 6, 9, 12...) and where two lists meet.',
    tryThis: 'Clap every 3 counts while someone else taps every 4. On which count do you both go together first?',
    ask: 'How could you find where they meet without counting all the way?',
  },
  sequence_pattern: {
    name: 'Number patterns',
    means: 'Spotting a number pattern and saying what comes next.',
    tryThis: 'Make a pattern with stairs, house numbers or blocks (2, 4, 6...). Take turns making a pattern for the other to continue.',
    ask: 'What is the rule, and how do you know it keeps going?',
  },
  numerical_patterns: {
    name: 'Two patterns side by side',
    means: 'Comparing two number patterns that follow different rules, term by term.',
    tryThis: 'Write two lists side by side: add 3 each time, and add 6 each time. What do you notice about each pair?',
    ask: 'How are the two patterns related?',
  },
  coordinate_first_quadrant: {
    name: 'Points on a grid',
    means: 'Finding a spot on a grid with two numbers: across, then up.',
    tryThis: 'Draw a simple grid treasure map. Hide a "treasure" at (3, 4) and take turns giving and following directions.',
    ask: 'Why does the order of the two numbers matter?',
  },
  signed_numbers: {
    name: 'Numbers below zero',
    means: 'Numbers below zero, like temperatures or floors below ground.',
    tryThis: 'Look at a thermometer or weather app for cold places. How far is -3 from 4? Use a number line on paper.',
    ask: 'How far apart are the two numbers, and how did you count it?',
  },
};

/** Words to praise the process (Gunderson et al. 2013): what they did, not who they are. */
export const PRAISE = {
  persisted: '"You kept going after it didn\'t work the first time."',
  hintThenSolved: '"You used the hint and then worked it out yourself."',
  newSkill: '"You had a go at something new."',
  ownWay: '"Can you show me how you did that?"',
} as const;
