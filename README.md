# Umadex: An improved reference database for the game Uma Musume: Pretty Derby

**Umadex** is a reference site and planning toolkit for the Global version of **Uma Musume: Pretty Derby**. It covers skills, support cards, trainees, events, courses, and races, and comes with tools for comparing them side by side, simulating training with your own deck, and figuring out which limit break is worth going for next. You can use it right in your browser at https://andrew123shi.github.io/Umadex/.

## Features

### Dex

Look up any skill, support card, trainee, or course in the Global release. Skill pages show the raw activation conditions, where on a course a skill can trigger, and every way to get it. Support card pages show effects at any level, what each limit break adds, and how the card ranks against others of its type. The Race Calendar lets you plan out a career's races for a trainee, and Events shows what each choice in an event rewards. Press `Ctrl+F` or `/` anywhere to search for anything.

### Comparisons

Compare as many support cards, trainees, or skills as you want at once, with no limit on how many you pin. There are three views: a sortable table that can show differences against a baseline, strips that show where your picks rank among everything else, and a scatter plot of any two stats with the Pareto Frontier drawn in.

### Training Simulator

Build a deck of six support cards and see what each training gives you. Average Turn weighs every combination of cards that could show up, while Exact Turn lets you roll a turn or drag cards between trainings yourself. Every scenario from URA Finale through Grandmasters is supported, along with scenario mechanics such as Unity Cup's Spirit Bursts, Trackblazer's shop items, and the Grandmasters Insight Tree. Decks are saved in your browser.

### Limit Breaks and Affinity

Limit Breaks estimates how much each support card adds over a career, so you can see which of your cards gains the most from its next copy. Affinity calculates the compatibility of a trainee with her parents and grandparents, and can fill in empty slots with good partners.

## Importing your support cards with Supoka

[Supoka](https://github.com/Andrew123Shi/Supoka) is a game plugin that automatically saves your owned support cards and their limit breaks to a `supoka.json` file while you play. If you do not already have it installed, see [Supoka installation](https://github.com/Andrew123Shi/Supoka#installation).

Once the file exists, open **My Support Cards** and choose `supoka.json` under **Import**. Comparisons and the Training Simulator can then use your actual limit breaks. You can also mark cards as owned by hand or paste lines like `30028 4` (card ID and limit break).

Your cards, decks, and notes are only stored in your browser. Use **Export** on the same page to back them up or move them to another device.

## Disclaimer

The Training Simulator and Limit Breaks pages are based on the publicly known training formula and will not be 100% accurate to what happens in the game. The failure rate between the game's known thresholds is an estimate, a few scenario bonuses are not modelled, and the career value used for limit breaks is a deliberately simple model meant for ranking cards, with assumptions you can adjust on that page. Take the results with a grain of salt.

## Acknowledgements

Umadex was inspired by the incredible developers at [uma.guide](https://uma.guide/) and [GameTora](https://gametora.com/umamusume). While the majority of the data in Umadex is pulled directly from the game itself, some data was sourced from uma.guide and Gametora as well. 

Umadex is not affiliated with Cygames, Inc.
