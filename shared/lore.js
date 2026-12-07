// What the game says about its world, taken word for word from LORE.md (the source: change it there first).
// Every relic has two readings, the humans' and the Visitors'; each side's operators log their own lines.
const RELIC_NOTES = {
 "A FAMILY PHOTO": {
  "human": "Five people on a porch, squinting into the sun. On the back: \"Summer, before.\" Nobody in Nine knows who they are, but someone pinned it up in the mess hall anyway.",
  "visitor": "Paper and dye that does nothing at all — and every shelter wall has one, facing the room where the food is shared. The scholars say it shows five hosts, close together, kept still. We had no way to keep a moment. We are making one."
 },
 "A WEDDING RING": {
  "human": "Gold, worn thin on one side. There are two names engraved inside.",
  "visitor": "A closed circle of gold, found still around a finger bone. The scholars say it marks rank. Thessa says it is a promise you wear on the hand you hold things with."
 },
 "A CHILD'S DRAWING": {
  "human": "Crayon: a house, a sun, and a second, smaller sun with a smiling face. It's dated the day before the Night.",
  "visitor": "A small host drew the Ember's braking light and gave it a glad face. Ixil asked to keep it. Ixil was on watch that night."
 },
 "A MUSIC BOX": {
  "human": "It plays eleven notes, then catches. The children in Nine fall asleep to it.",
  "visitor": "A pattern kept in bumps of metal, read by a comb of teeth. The hosts store their patterns so that they can be touched. We understand this one completely."
 },
 "A POCKET RADIO": {
  "human": "Tuned to the emergency band. Out in the city there's only static. Nobody broadcasts anymore.",
  "visitor": "One of the hosts' small listening machines, still tuned to a band that has been silent for twenty-three years. Whoever carried it was listening for someone. We know how that is."
 },
 "A LIBRARY CARD": {
  "human": "The library was eleven blocks from the first impact. One book is still checked out, due the day after the Night.",
  "visitor": "A permission, the scholars think, to hold knowledge for a while and then give it back. On the Ember, nothing is ever given back."
 },
 "A PAPER CRANE": {
  "human": "Folded from a page of evacuation instructions by someone waiting in the queue at the shelter doors. There's a story about folding a thousand of these. Nine has made four hundred and twelve.",
  "visitor": "A bird that cannot fly, made from words that did not help. The hosts make these while they wait. We have started making them too."
 },
 "A SEED PACKET": {
  "human": "Sunflowers. They expired before the Night, and the seeds are still inside. There's been nowhere to plant them.",
  "visitor": "Small seeds in a paper hold, waiting for a shore. We understand this one completely."
 },
 "A SINGING SHELL": {
  "human": "Hold it to your ear and you hear the sea. The old ones say it's only your own blood.",
  "visitor": "A shell from the hosts' sea, shaped like the reefs of the First Shore. The old ones hold it the way the hosts do — to hear a sea none of us has ever stood in."
 },
 "A GLASS FEATHER": {
  "human": "Sand from the beach where something came down on the Night, melted by the heat into the shape of a feather. It's pretty. Try not to think about it.",
  "visitor": "Where a piece of the Ember came down on the hosts' shore, the sand became this. It made a feather out of its own death. It was not trying to."
 },
 "A MESSAGE BOTTLE": {
  "human": "The note inside says: \"If you find this, the water is still good at the north pier. Tell everyone.\" There's no date, so nobody knows if it's from before or after.",
  "visitor": "The hosts put words in glass, give them to the water, and trust it. We weave ours and leave them in the wrecks, where the right hands would find them. Both are ways of speaking to someone you will never meet."
 },
 "A TIDE CLOCK": {
  "human": "It tells you when the sea comes in, not what time it is. It's still right, because the sea hasn't stopped.",
  "visitor": "The First Shore had no moon. From orbit we watch the hosts' tide come in under the ash, twice a day, without fail. It is the only thing down there that has not changed."
 },
 "A DOG TAG": {
  "human": "A name, a number and a blood type. Scratched into the back with a knife: \"IT WASN'T THEM.\" The council took the original, but operators keep making copies.",
  "visitor": "A host wore its name on metal so that its body could be named afterward. We weave ours. Theirs survive fire better."
 },
 "A CEASEFIRE FLAG": {
  "human": "A white sheet on a pipe. In the third year, someone carried it out toward a Visitor rig in the city. Only the flag came back.",
  "visitor": "A host walked toward one of our rigs carrying a pale cloth. The operator did not know what it meant, and fired. We have a rule for pale cloth now."
 },
 "A BENT MEDAL": {
  "human": "For Valor in the Defense of the Upper Districts. It's bent double, as if someone tried to snap it.",
  "visitor": "The hosts gave metal to the ones who fired on the Ember that night. Afterward, someone tried to break this one. We would like to know who."
 },
 "A FIELD RATION": {
  "human": "Still sealed, and probably still edible. The label says VICTORY.",
  "visitor": "The hosts packed food for a war that lasted one night. They are still eating it, in their holes."
 },
 "A BUS PASS": {
  "human": "Good for the month of the Night, on Route 9, the one that ran past the shelter doors.",
  "visitor": "A token for a long machine that carried many hosts together on a fixed path. Thessa says it was like the Ember. Except that it stopped, and people got off."
 },
 "A DOOR KEY": {
  "human": "No tag, and it fits nothing anyone has found. Operators try it in doors anyway.",
  "visitor": "The hosts locked small rooms away from each other. There are no locks on the Ember. We have never had anywhere else to go."
 },
 "A NEON LETTER": {
  "human": "An \"O\" from a sign, and the rest of the word is gone. In Nine the bets are split between OPEN and HOPE.",
  "visitor": "Light trapped in glass and bent into a shape. From orbit, the night before, the hosts' cities were made of shapes like this, all saying something. We never learned what any of it said."
 },
 "A SUBWAY MAP": {
  "human": "The red line ran forty meters down. The first shelter was one of its stations, and Nine still has the tiles.",
  "visitor": "A map of the tunnels under the city. The hosts already went underground a little, every day, long before the Night. Perhaps that is why some of them survived it."
 },
 "A ROAD ATLAS": {
  "human": "A route is highlighted in yellow to somewhere called Lake Ellery, and there's a coffee ring on page 40.",
  "visitor": "The hosts drew their whole world on paper so they could leave home and find their way back. We left home, and there is no way back."
 },
 "A LICENSE PLATE": {
  "human": "From a state that, as far as Nine knows, doesn't exist anymore. The motto still says THE OPEN ROAD.",
  "visitor": "Each of their small vehicles carried its own name in metal. The hosts named everything. We think this is why their radio was so loud."
 },
 "A CASSETTE TAPE": {
  "human": "The label says “ROAD TRIP MIX — DON'T TAPE OVER.” Somebody's whole summer, in twelve songs.",
  "visitor": "The hosts keep their voices on flat ribbons of rust. The scholars play them on a repaired machine, at night, and will not translate. One of the voices is laughing."
 },
 "A MOTEL KEY": {
  "human": "Room 12. The plastic tag says \"Drop in any mailbox. Postage guaranteed.\"",
  "visitor": "It promises to find its way home if anyone carries it, so Thessa carries it."
 },
 "A VISITOR LETTER": {
  "human": "Thread knotted in patterns across a flat frame. Kade says it's targeting data.",
  "visitor": "A letter to the hosts, written in the first week, to explain. It was never sent, because there was no one to send it to who could read it. We are still writing them."
 },
 "A COLD STAR-LAMP": {
  "human": "A dead Visitor light. Crews pried these off downed rigs, and they kept glowing for a long time afterward.",
  "visitor": "Every cabin on the Ember has one. When the person dies, the lamp is hung in the corridor with the others. This one came down in a rig, and it is cold because no one was left to carry it home."
 },
 "A WOVEN NAME": {
  "human": "A strip of intricate cloth, sewn into the hull of a Visitor wreck. It looks like decoration.",
  "visitor": "It is a name. Not a word for a person: the person. Some of the rigs in the city now have a host's name woven in beside ours, and we are not sure who is doing it."
 },
 "A WORN AIR FILTER": {
  "human": "From a Visitor rig's intake, clogged with our ash. Whatever they breathe up there, they're breathing this.",
  "visitor": "Ours are worse. The last clean ones are in a warehouse by the river, still in their wrappers. This is why we go down."
 },
 "A STAR CHART": {
  "human": "Someone's hand-drawn backyard astronomy. After the Night, they circled one point in red: the ship, which never sets now.",
  "visitor": "The hosts mapped their sky. A year before we arrived, one of them marked a new star with a question mark. It was our braking light. Someone down there saw us coming and wondered."
 },
 "A MOON ROCK": {
  "human": "From a museum, whose plaque says people flew to the moon and brought it back. The kids in Nine don't believe it.",
  "visitor": "The hosts went to their moon, and then they came home. They could have kept going, but they chose home. We did not understand that until we could not have it."
 },
 "A RED KITE": {
  "human": "A kite someone flew off a roof in the first spring after the Night, while the sky was still brown. The line was cut.",
  "visitor": "We saw it from orbit, the only red thing for a thousand kilometers, and thought it was a signal. It was a child's toy. We still watch for another."
 },
 "A WEATHER VANE": {
  "human": "An iron rooster that points where the wind comes from. Lately the wind brings a pollen nobody can identify.",
  "visitor": "From orbit, the green over the hosts' city grows a little more each year, in the shape of the First Shore's coasts. We do not know what is growing. We are afraid to hope."
 }
};
// operator logs on the launch screen: your own side's, and now and then a line that reads either way
const LOGS = {
  human: [
    "LOG: THE COUNCIL SAYS THEY BOMBED US. GRANDMA SAYS THEY NEVER FIRED.",
    "LOG: SCRUBBER 4 IS DOWN AGAIN. WE NEED COPPER.",
    "LOG: A VISITOR RIG TOOK THE FILTERS. ALL OF THEM.",
    "LOG: WE HAVE FOLDED 412 CRANES.",
    "LOG: THE SUNFLOWER SEEDS STILL WON'T GROW DOWN HERE.",
    "LOG: KADE BURNED THE LETTER. HE KEPT ONE THREAD.",
    "LOG: SHELTER FOUR CALLED TODAY. THEN NOTHING.",
    "LOG: IF THEY WANTED US DEAD, WHY THE FLOWERS?",
    "LOG: THE GATES STILL OPEN FOR CONVOYS. THERE ARE NO CONVOYS.",
    "LOG: SOMEONE WOVE MY NAME INTO A WRECK.",
    "LOG: THE LIFT CAME. SO DID THE YELLOW ONES.",
    "LOG: THE CELL CAME BACK OVER THE WALL. THE RIG DIDN'T."
  ],
  visitor: [
    "LOG: THE AIR IS THINNER. WE GO DOWN AGAIN.",
    "LOG: WE NEVER LANDED.",
    "LOG: THREE MORE CABINS SEALED THIS CYCLE.",
    "LOG: ANOTHER LAMP WENT COLD TONIGHT.",
    "LOG: WE TAKE WHAT WE NEED. THEY TAKE WHAT THEY NEED.",
    "LOG: A HOST RIG CARRIED A MUSIC BOX PAST ME. I LET IT.",
    "LOG: THE ORBIT IS LOWER THAN LAST YEAR.",
    "LOG: THEIR TIDE STILL COMES IN TWICE A DAY.",
    "LOG: NO ONE ON THE EMBER HAS EVER TOUCHED GROUND.",
    "LOG: WE STILL WRITE THEM LETTERS. WE STILL DON'T SEND THEM.",
    "LOG: THE PALE FLOWERS FEEL LIKE HOME. THEY CANNOT BE.",
    "LOG: THE YELLOW WATCHERS OPEN THE DOOR, THEN SHOOT WHOEVER USES IT."
  ],
  either: [
    'LOG: FLOWERS GROW BEST IN THE CRATERS.', 'LOG: SOME RIGS HUM WHEN THEY THINK NO ONE IS WATCHING.', 'LOG: THE GATES SOUND LIKE THUNDER WHEN THEY SHUT.',
    'LOG: FOUND A GARDEN ON A ROOF. LEFT IT ALONE.', 'LOG: THE BIRDS CAME BACK TO THE OVERPASS.', 'LOG: WE TRADE WHAT THE DEAD LEFT BEHIND.',
  ],
};
// the bots who appear in the lore fly for their own side (the rest pick either)
const LORE_SIDES = { Kade: 'human', Juno: 'human', Ixil: 'visitor', Thessa: 'visitor' };
module.exports = { RELIC_NOTES, LOGS, LORE_SIDES };
