// What the game says about its world, taken word for word from LORE.md (the source: change it there first).
// Every relic belongs to one side, and only that side knows its story; each side's operators log their own lines.
const RELIC_NOTES = {
 "A FAMILY PHOTO": {
  "side": "human",
  "story": "Five people on a porch, squinting into the sun. It was in a safe-deposit box with the deed to a house that isn't there anymore. Hale knew the girl on the end at once: Hale's mother, at nine."
 },
 "A FAMILY CORD": {
  "side": "visitor",
  "story": "A cord with a knot for every generation of one family since home, thirty-six of them, the last tied the year we arrived. That family lived on Deck Three, and nobody is left to tie the next one. We tied the cord into a rig, as we do for our dead, and the rig was hit and cached it in a vault before it could bring it home."
 },
 "A MUSIC BOX": {
  "side": "human",
  "story": "It plays eleven notes, then catches. A jeweler kept it in his own safe-deposit box, with a note: \"For Ana, when she's old enough.\" Hale played it over Nine's radio every night of the war, for the children."
 },
 "A KNOTTED SONG": {
  "side": "visitor",
  "story": "A lullaby tied in thread, so it can ride in a rig. It's eleven notes, and it stops where it does because the humans' music box catches there: we learned it off their radio, in the war. A parent tied it into their child's rig, and the rig went down and cached it in a vault."
 },
 "A POCKET RADIO": {
  "side": "human",
  "story": "Kept on the emergency band at the shelter doors for the whole first year. In the first week, the woman who carried it wrote down a voice reading a letter in careful English, at the same hour every day, and the army told her it was a trick. When she died, Nine locked the radio and her notebook in a vault with the shelter's records, and the notebook has never turned up."
 },
 "A VISITOR LETTER": {
  "side": "visitor",
  "story": "The first letter: who we are, why our drive pointed at them, and that we never fired. We read it on their emergency band every day for a year, and nobody answered. In the war every rig carried a copy in thread, in case one ever got close enough to hand it over, and this one was cached in a vault when its rig was hit."
 },
 "A PAPER CRANE": {
  "side": "human",
  "story": "Folded from a page of evacuation instructions by someone waiting at the shelter doors on the Night. There's a story about folding a thousand of these, and Nine has made four hundred and twelve. Nine's crews hid the first one in a vault in the war, with the other things they couldn't risk losing."
 },
 "A THREAD CRANE": {
  "side": "visitor",
  "story": "A paper crane copied in thread by an operator who found one in a wreck and couldn't work out what it was for. Ixil looked at it a long time and said it looks like waiting. Our children fold them now, every rig carries one, and this one was cached in a vault with a downed rig's cargo."
 },
 "A GLASS FEATHER": {
  "side": "human",
  "story": "Beach sand melted into the shape of a feather, where something hit the shore on the Night. Nine says it was a warhead meant for the port that missed. A diver sold pieces of it as charms in the war and kept this one in a vault."
 },
 "A HULL TILE": {
  "side": "visitor",
  "story": "From the part of the Ember the warhead tore away. Fourteen people were in that section when it came down on the beach and turned the sand to glass. One of our rigs dug this tile out of the glass in the war and cached it in a vault, meaning to bring it home."
 },
 "A MESSAGE BOTTLE": {
  "side": "human",
  "story": "The note inside says: \"If you find this, the water is still good at the north pier. Tell everyone.\" It washed up in the first spring, and by the time anyone went, the north pier's water had gone bad too. Whoever found it locked it in a vault, as if it might still matter."
 },
 "A MESSAGE FLOAT": {
  "side": "visitor",
  "story": "We couldn't land, so in the first year we dropped forty floats into their sea, each with the letter tied inside. Most sank. This is the only one we know reached land: one of our rigs found it in a bank vault, where a human had locked it away as evidence."
 },
 "A DOG TAG": {
  "side": "human",
  "story": "A name, a number and a blood type, and scratched into the back: \"IT WASN'T THEM.\" It belonged to an officer at the battery that fired first, who read the launch records in the fourth year, walked into the city unarmed to tell the Visitors, and was shot by a sentry. The crew who found the body kept the tag in a vault and told nobody what it said."
 },
 "A WOVEN NAME": {
  "side": "visitor",
  "story": "A human's name, tied in thread. In the fourth year, a human on foot walked toward one of our rigs by the river with empty hands, and a sentry shot them before they reached it; our operator copied the name off the tag around their neck. We tie the names of our dead into our rigs, and this rig went down and cached it in a vault before it could bring the name home."
 },
 "A BENT MEDAL": {
  "side": "human",
  "story": "For Valor in the Defense of the Upper Districts, given to every crew at the battery that fired first. This one is bent double. Its owner bent it the night they read the launch records, and put it in a bank vault rather than keep it at home."
 },
 "A WATCH LOG": {
  "side": "visitor",
  "story": "Ixil's watch log for the Night. It shows the first launch coming from one place, at us, then the others answering each other, and on every line, in Ixil's hand: we did not fire. Ixil had a copy tied into every rig in the war, in case a human ever asked, and this one was cached in a vault."
 },
 "A BUS PASS": {
  "side": "human",
  "story": "Good for the month of the Night, on Route 9. That night, the driver of the last Route 9 bus kept going to the end of the line, with forty people on board, and stopped under the interchange. That was the start of Nine, and in the war Nine kept the driver's pass in a vault in the city, with its records."
 },
 "A SHUTTLE LIST": {
  "side": "visitor",
  "story": "The forty names for the first shuttle down, chosen by lot after nine hundred years. The warhead destroyed every shuttle we had, so none of them ever went. Thessa's grandmother was on it, and Thessa tied the list into her rig; when the rig went down, it cached the list in a vault."
 },
 "A DOOR KEY": {
  "side": "human",
  "story": "To apartment 4C, 31 Alder Street, which isn't standing anymore. Its owner left a spare in a safe-deposit box before going to stay with a sister for a week, the week of the Night. Operators try it in doors anyway."
 },
 "A DECK THREE KEY": {
  "side": "visitor",
  "story": "The Ember was built without locks, because there was never anywhere else to go. When Deck Three's air began to fail, we sealed it and made a key, the first lock in nine hundred years, so nobody would go back for their things. Someone who had lived there carried a copy in their rig, and the rig cached it in a vault in the war."
 },
 "A ROAD ATLAS": {
  "side": "human",
  "story": "A route highlighted in yellow to Lake Ellery, and a coffee ring on page 40. A family meant to drive there the morning after the Night, and kept the atlas in their box at the bank with their passports. Nobody from Nine has been that far."
 },
 "A VOYAGE MAP": {
  "side": "visitor",
  "story": "The Ember's route, nine hundred years long, with the landing site marked at the end: the hills east of the city. Every child who grew up on the Ember learned it by heart. We tied a copy into the first rigs we built, and this one was cached in a vault in the first year of the war."
 },
 "A FIELD NOTE": {
  "side": "human",
  "story": "A page from the notebook of the soldier who gave the order at Exit Four: \"Six of them. No weapons that we could see. They were blowing a horn, over and over, like they wanted us to hear.\" Four's council locked it in a vault and taught the day as the one Four drove off an invasion."
 },
 "A LANDING LAMP": {
  "side": "visitor",
  "story": "The lamp the six carried at Four, lit, so the humans would see them coming openly. Four's people took it from the field and locked it in a vault with the rest of the six's things. It's the only thing of theirs that has come back to us."
 },
 "A CEASEFIRE FLAG": {
  "side": "human",
  "story": "A white sheet on a pipe. In the fifth year, a Nine operator sent their rig toward a Visitor rig by the river carrying it, and the Visitor rig fired. Nine's crews pulled the flag out of the wreck and cached it in a vault, and nobody tried again."
 },
 "A WHITE RAG": {
  "side": "visitor",
  "story": "In the fifth year, a human rig came toward one of ours carrying a white sheet, and our operator, who didn't know what it meant, fired. When we learned what white cloth means to them, we made a rule: no rig fires on it, and every rig carries a white rag tied to one limb. The humans have never noticed, and this one was cached in a vault with a downed rig's cargo."
 },
 "A HEADSET": {
  "side": "human",
  "story": "An operator's headset, still wired into a Nine rig that has been walking on its own since its operator died. Under a war order nobody cancelled, the rig caches what it loots in a bank vault, and it has for six years. This was in its vault."
 },
 "A COLD STAR-LAMP": {
  "side": "visitor",
  "story": "Every cabin on the Ember had a lamp, and we brought them all down with us: when someone dies, theirs is hung in the corridor with the others. This one was in a rig that kept walking for a year after its operator died, caching what it found in a vault the way it was told to. Their lamp had been hanging in the corridor for a year by then."
 },
 "A RED KITE": {
  "side": "human",
  "story": "A twelve-year-old flew it off a bank roof in the first spring, while the sky was still brown, so anyone else alive would see where people were. Nobody came. That family slept in the bank's vault that year, and the kite stayed there when they left for Nine."
 },
 "A SIGNAL MIRROR": {
  "side": "visitor",
  "story": "We saw the kite from orbit, the only red thing for a thousand kilometers, and flashed sunlight back at it with this mirror from a window, every pass, for a month. Nobody saw. Years later we fitted it to a rig so it could finally flash at someone close, and it was cached in a vault when the rig went down."
 },
 "A WEATHER VANE": {
  "side": "human",
  "story": "An iron rooster a family took down from their farm east of the city in the first year and kept in a bank vault, meaning to put it back up. When the wind comes from the hills now, it carries a pollen nobody can name. The beans at Nine come up best where it lands."
 },
 "A SEED CASE": {
  "side": "visitor",
  "story": "From one of the colony robots we sent down in the third year to clear ground in the hills and plant it, the way the colony was planned. The humans saw machines digging and called it a beachhead, and that was the war. Nine's people took the case from the wreck and locked it in a vault, and the flowers from the seed it spilled clean the ground they grow in."
 }
};
// operator logs on the launch screen: your own side's, and now and then a line that reads either way
const LOGS = {
  "human": [
    "LOG: THE COUNCIL SAYS THEY BOMBED US. GRANDMA SAYS THEY NEVER FIRED.",
    "LOG: PURIFIER 4 IS DOWN AGAIN. WE NEED COPPER.",
    "LOG: A VISITOR RIG TOOK THE FILTERS. ALL OF THEM.",
    "LOG: WE HAVE FOLDED 412 CRANES.",
    "LOG: THE SUNFLOWER SEEDS STILL WON'T COME UP.",
    "LOG: KADE BURNED THE LETTER. HE KEPT ONE THREAD.",
    "LOG: EXIT FOUR CALLED TODAY. THEN NOTHING.",
    "LOG: FLOWERS IN THE CRATER BY THE RIVER. NOBODY KNOWS WHAT KIND.",
    "LOG: THE WALL STILL STANDS DOWN FOR ITS CREWS. THERE ARE NO CREWS.",
    "LOG: SOMEONE WOVE MY NAME INTO A WRECK.",
    "LOG: THE LIFT CAME. SO DID THE YELLOW ONES.",
    "LOG: THE CELL CAME BACK OVER THE WALL. THE RIG DIDN'T.",
    "LOG: PURIFIERS AT 61 PERCENT. LAST YEAR, 64.",
    "LOG: BEANS CAME UP IN THE BED BY THE FLOWERS. NOWHERE ELSE.",
    "LOG: GRANDPA WAS AT FOUR WHEN THEY LANDED. HE WON'T TALK ABOUT IT.",
    "LOG: MY RIG HAS NINETEEN KILL MARKS FROM THE WAR. NONE OF THEM ARE MINE.",
    "LOG: TRUCK DRIVER SAYS SHE SAW LIGHTS IN THE HILLS EAST OF THE CITY.",
    "LOG: A VISITOR SAID GOOD NIGHT ON THE WALL CHANNEL. NOBODY ANSWERED.",
    "LOG: WREN LEFT A LIST AT THE LIFT DOOR AGAIN. NEVER COMES OUT.",
    "LOG: RIG 6 CAME BACK FULL. NOBODY WAS RUNNING IT."
  ],
  "visitor": [
    "LOG: WE TAKE WHAT WE NEED. THEY TAKE WHAT THEY NEED.",
    "LOG: THE AIR IS THINNER. WE GO DOWN AGAIN.",
    "LOG: THE CAMP IN THE HILLS HAS WATER NOW.",
    "LOG: THIS RIG STILL HAS WAR ORDERS IN IT. WE LEAVE THEM.",
    "LOG: THREE MORE CABINS SEALED THIS CYCLE.",
    "LOG: ANOTHER LAMP IN THE CORRIDOR TONIGHT.",
    "LOG: A HUMAN RIG CARRIED A MUSIC BOX PAST ME. I LET IT.",
    "LOG: AIR PLANT AT 58 PERCENT. LAST YEAR, 61.",
    "LOG: THEIR TIDE STILL COMES IN TWICE A DAY.",
    "LOG: WE CAME DOWN. WE STILL CANNOT BREATHE IT.",
    "LOG: WE STILL WRITE THEM LETTERS. WE DON'T SEND THEM ANYMORE.",
    "LOG: OUR GREEN REACHED THE RIVER THIS YEAR.",
    "LOG: THE YELLOW WATCHERS OPEN THE DOOR, THEN SHOOT WHOEVER USES IT.",
    "LOG: THE RIG WAS STILL LOOTING WHEN WE FOUND ITS OPERATOR.",
    "LOG: THE EMBER WENT OVER TONIGHT. NOBODY ON IT NOW.",
    "LOG: WREN WALKS THEIR RIGS BETTER THAN THEY DO. WE LEAVE IT.",
    "LOG: A HUMAN POST LEFT FILTERS IN AN OPEN CRATE. WE LEFT COPPER."
  ],
  "either": [
    "LOG: FLOWERS GROW BEST IN THE CRATERS.",
    "LOG: SOME RIGS KEEP LOOTING AFTER THE SIGNAL DROPS.",
    "LOG: THE WALL GUNS SOUND LIKE THUNDER WHEN THEY COME BACK.",
    "LOG: FOUND A GARDEN ON A ROOF. LEFT IT ALONE.",
    "LOG: THE BIRDS CAME BACK TO THE OVERPASS.",
    "LOG: WE TRADE WHAT THE DEAD LEFT BEHIND.",
    "LOG: NOBODY ASKS WHO YOU FLY FOR. THAT'S THE RULE.",
    "LOG: POST 31 WENT QUIET. WE CHECK ON IT NEXT STAND-DOWN."
  ]
};
// the voices on the link: Hale (Nine) and Ixil (the Ember) give the keeper jobs. The first launch line is a new player's first
const VOICES = {
  "human": {
    "launch": [
      "HALE: KEEPER. NINE NEEDS COPPER. WATCH FOR THE YELLOW ONES.",
      "HALE: PURIFIER 4 IS DOWN AGAIN. BRING BACK WIRE.",
      "HALE: THE COUNCIL WANTS RELICS. DON'T ASK ME WHY.",
      "HALE: STAY OFF THE PLAZA. GET OUT BEFORE THE GATES.",
      "HALE: THE KIDS ARE COUNTING YOUR LOADS. NO PRESSURE.",
      "HALE: IF YOU SEE A RIG FROM EXIT FOUR, TELL ME.",
      "HALE: KADE'S OUT THERE TODAY. DON'T SHOOT HIM BY MISTAKE.",
      "HALE: THAT RIG FOUGHT TWELVE YEARS. BRING IT BACK."
    ],
    "home": [
      "HALE: LOAD'S IN. THAT'S A WEEK OF CLEAN WATER.",
      "HALE: THE KIDS SAW THE TRUCK COME IN.",
      "HALE: GOOD. SAME TIME TOMORROW.",
      "HALE: THE COUNCIL SAYS THANKS. I SAY IT LOUDER."
    ],
    "down": [
      "HALE: RIG'S GONE. THE CELL CAME BACK. IT ALWAYS DOES.",
      "HALE: DON'T TAKE IT HARD. THE CITY WINS MOST DAYS.",
      "HALE: WE'LL BUILD ANOTHER. WE ALWAYS DO.",
      "HALE: YOU'RE STILL ON THE WALL. THAT'S WHAT MATTERS."
    ]
  },
  "visitor": {
    "launch": [
      "IXIL: KEEPER. WE NEED FILTERS. THE AIR WILL NOT WAIT.",
      "IXIL: DECK SEVEN'S AIR IS THINNER. WE NEED COPPER.",
      "IXIL: IF A RIG CARRIES WHITE CLOTH, DO NOT FIRE.",
      "IXIL: MY HANDS ARE TOO SLOW NOW. YOU TAKE IT.",
      "IXIL: SIX OF US WENT DOWN ONCE. WE STILL TIE THEIR NAMES.",
      "IXIL: THE YELLOW WATCHERS ARE NOT ANGRY. DO NOT BE ANGRY BACK.",
      "IXIL: THIS RIG GUARDED OUR FIELDS IN THE WAR. BE KIND TO IT.",
      "IXIL: THE POSTS NEED FILTERS. THE HILLS NEED WIRE. BRING EITHER.",
      "IXIL: THESSA IS OUT TODAY. YOU WILL NOT KNOW WHICH ONE."
    ],
    "home": [
      "IXIL: THE LOAD IS SAFE. THANK YOU, KEEPER.",
      "IXIL: WE WILL BREATHE EASIER THIS CYCLE.",
      "IXIL: THESSA SAYS THANK YOU. SHE DOES NOT SAY IT OFTEN.",
      "IXIL: IT IS ALL HERE. WE WILL USE ALL OF IT."
    ],
    "down": [
      "IXIL: THE RIG IS GONE. WE WILL TIE ITS NAME.",
      "IXIL: DO NOT BE SORRY. WE ARE USED TO LOSING THINGS.",
      "IXIL: THE CELL CAME OVER THE WALL. ONE THING ALWAYS COMES HOME.",
      "IXIL: REST, KEEPER. THE GATES WILL OPEN AGAIN."
    ]
  }
};
// the bots who appear in the lore fly for their own side (the rest pick either)
const LORE_SIDES = { Kade: 'human', Juno: 'human', Ixil: 'visitor', Thessa: 'visitor' };
module.exports = { RELIC_NOTES, LOGS, VOICES, LORE_SIDES };
