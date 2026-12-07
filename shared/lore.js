// What the game says about its world, taken word for word from LORE.md (the source: change it there first).
// Every relic has two readings, the humans' and the Visitors'; each side's operators log their own lines.
const RELIC_NOTES = {
 "A FAMILY PHOTO": {
  "human": "Five people on a porch, squinting into the sun. On the back: \"Summer, before.\" Nobody in Nine knows who they are, but someone pinned it up in the mess hall anyway.",
  "visitor": "Paper and dye that does nothing. We find them in almost every ruined home, on a wall where everyone would see. Five of them standing close, kept still, so they could look at each other after."
 },
 "A WEDDING RING": {
  "human": "Gold, worn thin on one side. There are two names engraved inside.",
  "visitor": "A circle of gold, found still on a finger bone. Ixil thought it marked rank. Thessa says it is a promise you wear on the hand you hold things with."
 },
 "A CHILD'S DRAWING": {
  "human": "Crayon: a house, a sun, and a second, smaller sun with a smiling face. It's dated the day before the Night.",
  "visitor": "A child drew our braking light and gave it a happy face. Ixil asked to keep it. Ixil was on watch that night."
 },
 "A MUSIC BOX": {
  "human": "It plays eleven notes, then catches. The children in Nine fall asleep to it.",
  "visitor": "A song kept in bumps of metal, so it can be held. We keep ours by singing them. There are fewer of us to sing them every year."
 },
 "A POCKET RADIO": {
  "human": "Tuned to the emergency band. Out in the city there's only static. Nobody broadcasts anymore.",
  "visitor": "We learned their words from radios like this, for thirty years, and then we used them to answer. This one is still tuned to the band that went quiet first. Whoever carried it was waiting for someone too."
 },
 "A LIBRARY CARD": {
  "human": "The library was eleven blocks from the first impact. One book is still checked out, due the day after the Night.",
  "visitor": "Their libraries lent knowledge to anyone and trusted them to bring it back. On the Ember, the old ones keep what we know. Every year some of it dies with them."
 },
 "A PAPER CRANE": {
  "human": "Folded from a page of evacuation instructions by someone waiting in line at the shelter doors. There's a story about folding a thousand of these. Nine has made four hundred and twelve.",
  "visitor": "A bird that cannot fly, folded from instructions that did not help. They make these while they wait. We have started making them too."
 },
 "A SEED PACKET": {
  "human": "Sunflowers. They expired before the Night, and the seeds are still inside. Nothing planted in Nine's ground comes up, so nobody has tried.",
  "visitor": "Seeds in a paper envelope, kept for a spring that didn't come. We carried ours for nine hundred years for the same reason. Some of them fell with our ship, and they are growing in their ground now."
 },
 "A SINGING SHELL": {
  "human": "Hold it to your ear and you hear the sea. The old ones say it's only your own blood.",
  "visitor": "A shell from their sea, shaped like the reefs in our oldest pictures of home. The old ones hold it to their ears the way the humans do. None of us has ever heard a real sea."
 },
 "A GLASS FEATHER": {
  "human": "Sand from a beach where something came down on the Night, melted into the shape of a feather. It's pretty. Try not to think about it.",
  "visitor": "A piece of our ship came down on their beach and turned the sand to glass. This is the shape it left."
 },
 "A MESSAGE BOTTLE": {
  "human": "The note inside says: \"If you find this, the water is still good at the north pier. Tell everyone.\" There's no date, so nobody knows if it's from before or after.",
  "visitor": "They put words in glass and give them to the water. We tie ours into the wrecks, where the right hands might find them. Both are ways of talking to someone you'll never meet."
 },
 "A TIDE CLOCK": {
  "human": "It tells you when the sea comes in, not what time it is. It's still right, because the sea hasn't stopped.",
  "visitor": "Home had no moon, and no tides. From orbit we watch their sea come in under the ash, twice a day. It's the only thing down there that hasn't changed."
 },
 "A DOG TAG": {
  "human": "A name, a number and a blood type. Scratched into the back with a knife: \"IT WASN'T THEM.\" The council took the original, but operators keep making copies.",
  "visitor": "They wore their names on metal, so their bodies could be named afterward. We tie ours in thread. Theirs survive fire better."
 },
 "A CEASEFIRE FLAG": {
  "human": "A white sheet on a pipe. In the third year, someone carried it out toward a Visitor rig in the city. Only the flag came back.",
  "visitor": "A human rig came toward one of ours carrying a white cloth. The operator didn't know what it meant, and fired. We have a rule for white cloth now."
 },
 "A BENT MEDAL": {
  "human": "For Valor in the Defense of the Upper Districts. It's bent double, as if someone tried to snap it.",
  "visitor": "They gave metal to the ones who fired on the Ember that night. Afterward, someone tried to break this one. We would like to know who."
 },
 "A FIELD RATION": {
  "human": "Still sealed, and probably still edible. The label says VICTORY.",
  "visitor": "Food packed for a war that lasted one night. They ate it through the twelve years of the next one, and they are still eating it."
 },
 "A BUS PASS": {
  "human": "Good for the month of the Night, on Route 9, the one that ran out to the interchange where Nine is now.",
  "visitor": "A pass for a long machine that carried many of them together on a fixed path. Thessa says it was like the Ember, except that it stopped, and people got off."
 },
 "A DOOR KEY": {
  "human": "No tag, and it fits nothing anyone has found. Operators try it in doors anyway.",
  "visitor": "They locked their rooms away from each other. There are no locks on the Ember. There has never been anywhere else to go."
 },
 "A NEON LETTER": {
  "human": "An \"O\" from a sign. The rest of the word is gone. In Nine they still argue about what it said.",
  "visitor": "From orbit, the night we arrived, their cities were covered in words made of light. We could read some of them. By morning they were all dark."
 },
 "A SUBWAY MAP": {
  "human": "The red line ran forty meters down. On the Night, people sheltered in its stations, and came up a year later. The oldest in Nine can still name every stop.",
  "visitor": "A map of the tunnels under the city. They were already going underground every day, long before the Night. It may be why any of them are still alive."
 },
 "A ROAD ATLAS": {
  "human": "A route is highlighted in yellow to somewhere called Lake Ellery, and there's a coffee ring on page 40.",
  "visitor": "They drew their whole world on paper so they could leave home and find their way back. We left home. There is no way back."
 },
 "A LICENSE PLATE": {
  "human": "From a state that, as far as Nine knows, doesn't exist anymore. The motto still says THE OPEN ROAD.",
  "visitor": "They named everything, even their machines. Ours had numbers. Since the Night, we have started giving the rigs names."
 },
 "A CASSETTE TAPE": {
  "human": "The label says \"ROAD TRIP MIX — DON'T TAPE OVER.\" Nobody had made tapes for a hundred years before the Night. Somebody made this one anyway.",
  "visitor": "Voices kept on a ribbon of tape. The old ones play it at night on a repaired machine and won't say what the words mean. One of the voices is laughing."
 },
 "A MOTEL KEY": {
  "human": "Room 12. The plastic tag says \"Drop in any mailbox. Postage guaranteed.\"",
  "visitor": "It promises to find its way home if anyone carries it, so Thessa carries it."
 },
 "A VISITOR LETTER": {
  "human": "Thread knotted in patterns across a flat frame. Kade says it's targeting data.",
  "visitor": "A letter to the humans, written in the first week after the Night, to explain. We broadcast it every day for a year, and nobody answered. After Four, we stopped sending them, but we are still writing them."
 },
 "A COLD STAR-LAMP": {
  "human": "A dead Visitor light. Crews pried these off downed rigs, and they kept glowing for a long time afterward.",
  "visitor": "Every cabin on the Ember has a lamp, and when someone dies, theirs is hung in the corridor with the others. This one was found in a rig that was still walking. Its operator had been dead for a year."
 },
 "A WOVEN NAME": {
  "human": "A strip of fine knotted cloth from the hull of a Visitor wreck. It looks like decoration.",
  "visitor": "It is a name. We tie the names of our dead into the rigs that carry them home. Some rigs now carry human names, too."
 },
 "A WORN AIR FILTER": {
  "human": "From a Visitor rig's intake, clogged with our ash. Whatever they breathe up there, they're breathing this.",
  "visitor": "Ours are worse. The last clean ones are in a warehouse by the river, still in their wrappers. This is why we go down."
 },
 "A STAR CHART": {
  "human": "Someone's hand-drawn backyard astronomy. After the Night, they drew one line across it in red: the path of the ship, which crosses the sky every ninety minutes now.",
  "visitor": "A year before we arrived, one of them marked a new star on this with a question mark. It was us. Someone down there saw us coming and wondered who we were."
 },
 "A MOON ROCK": {
  "human": "From a museum. The plaque says people flew to the moon, two hundred years before the Night, and brought it back. The kids in Nine don't believe it.",
  "visitor": "They flew to their moon, picked up a stone, and flew home. We have been flying for nine hundred years. We have never picked anything up."
 },
 "A RED KITE": {
  "human": "Someone flew it off a roof in the first spring after the Night, while the sky was still brown. The line was cut.",
  "visitor": "We saw it from orbit, the only red thing for a thousand kilometers, and thought someone was signaling us. We flashed our lights back. Nobody saw."
 },
 "A WEATHER VANE": {
  "human": "An iron rooster that points where the wind comes from. Lately the wind carries a pollen nobody can name.",
  "visitor": "From orbit, the green over their city spreads a little every year, along the line where our ship came down. It is our seed, doing what it was bred to do. The ground under it is coming clean, and they don't know."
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
    "LOG: A FLASH OVER THE HILLS LAST NIGHT. SOMETHING CAME DOWN IN PIECES.",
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
    "LOG: THE ORBIT IS LOWER THAN LAST YEAR.",
    "LOG: THEIR TIDE STILL COMES IN TWICE A DAY.",
    "LOG: NO ONE ON THE EMBER HAS EVER STOOD ON GROUND.",
    "LOG: WE STILL WRITE THEM LETTERS. WE DON'T SEND THEM ANYMORE.",
    "LOG: OUR GREEN REACHED THE RIVER THIS YEAR.",
    "LOG: THE YELLOW WATCHERS OPEN THE DOOR, THEN SHOOT WHOEVER USES IT.",
    "LOG: THE RIG WAS STILL LOOTING WHEN WE FOUND ITS OPERATOR.",
    "LOG: THE NEW LANDER NEEDS SEATS AND AIR. WE HAVE THE SEATS."
  ],
  "either": [
    "LOG: FLOWERS GROW BEST IN THE CRATERS.",
    "LOG: SOME RIGS KEEP LOOTING AFTER THE SIGNAL DROPS.",
    "LOG: THE WALL GUNS SOUND LIKE THUNDER WHEN THEY COME BACK.",
    "LOG: FOUND A GARDEN ON A ROOF. LEFT IT ALONE.",
    "LOG: THE BIRDS CAME BACK TO THE OVERPASS.",
    "LOG: WE TRADE WHAT THE DEAD LEFT BEHIND."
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
      "IXIL: KEEPER. WE NEED FILTERS. THE OTHER RIGS ARE COLD TOO.",
      "IXIL: DECK SEVEN IS COLDER. WE NEED COPPER.",
      "IXIL: IF A RIG CARRIES WHITE CLOTH, DO NOT FIRE.",
      "IXIL: MY HANDS ARE TOO SLOW NOW. YOU TAKE IT.",
      "IXIL: SIX OF US WENT DOWN ONCE. WE STILL TIE THEIR NAMES.",
      "IXIL: THE YELLOW WATCHERS ARE NOT ANGRY. DO NOT BE ANGRY BACK.",
      "IXIL: THIS RIG GUARDED OUR FIELDS IN THE WAR. BE KIND TO IT.",
      "IXIL: THE HILLS NEED WIRE. THE SHIP NEEDS FILTERS. BRING EITHER.",
      "IXIL: THESSA IS OUT TODAY. YOU WILL NOT KNOW WHICH ONE."
    ],
    "home": [
      "IXIL: THE LOAD IS SAFE. THANK YOU, KEEPER.",
      "IXIL: WE WILL BE WARM THIS CYCLE.",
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
