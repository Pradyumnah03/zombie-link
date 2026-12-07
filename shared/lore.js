// What the game says about its world, taken word for word from LORE.md (the source: change it there first).
// Every relic has two readings, the humans' and the Visitors'; each side's operators log their own lines.
const RELIC_NOTES = {
 "A FAMILY PHOTO": {
  "human": "Five people on a porch, squinting into the sun. On the back: \"Summer, before.\" Nobody in Nine knows who they are, but someone pinned it up in the mess hall anyway.",
  "visitor": "A flat window that holds one moment and will not let it change. Five hosts, close together, mouths open in the shape they make when they are not afraid. We had no word for wanting to keep a moment, so we are making one."
 },
 "A WEDDING RING": {
  "human": "Gold, worn thin on one side. There are two names engraved inside.",
  "visitor": "A closed circle, found still around a finger bone. The scholars say it marks rank. Thessa says it is a promise you wear on the hand you hold things with."
 },
 "A CHILD'S DRAWING": {
  "human": "Crayon: a house, a sun, and a second, smaller sun with a smiling face. It's dated the day before the Night.",
  "visitor": "A small host drew the Lamp's braking light and gave it a glad face. Ixil asked to keep it. Ixil has not sung since."
 },
 "A MUSIC BOX": {
  "human": "It plays eleven notes, then catches. The children in Nine fall asleep to it.",
  "visitor": "When the lid opens, it sings the same song the hosts' radio played in the year the eggs were sealed. We sang it back to them, on the night."
 },
 "A POCKET RADIO": {
  "human": "Tuned to the emergency band. Out in the city there's only static, and under it, very faint, something like humming.",
  "visitor": "One of the hosts' small listening machines. We sang into a billion of them at once. We did not know how small they were."
 },
 "A LIBRARY CARD": {
  "human": "The library was eleven blocks from the first impact. One book is still checked out, due the day after the Night.",
  "visitor": "A permission, the scholars think, to hold knowledge for a while and then give it back. On the Lamp, nothing is ever given back."
 },
 "A PAPER CRANE": {
  "human": "Folded from a page of evacuation instructions by someone waiting in the queue at the shelter doors. There's a story about folding a thousand of these. Nine has made four hundred and twelve.",
  "visitor": "A bird that cannot fly, made from words that did not help. The hosts make these while they wait. We have started making them too."
 },
 "A SEED PACKET": {
  "human": "Sunflowers. They expired before the war, and the seeds are still inside. There's been nowhere to plant them.",
  "visitor": "Small sleepers in a paper hold, waiting for a shore. We understand this one completely."
 },
 "A SINGING SHELL": {
  "human": "Hold it to your ear and you hear the sea. The old ones say it's only your own blood.",
  "visitor": "The reefs of the First Shore sang until they stopped, and this shell sounds like them. Wakers ask to hold it before they die."
 },
 "A GLASS FEATHER": {
  "human": "Sand from the beach where something came down in the war, melted by the heat into the shape of a feather. It's pretty. Try not to think about it.",
  "visitor": "Where one of our planters fell on the hosts' shore, the sand became this. It made a feather out of its own death. It was not trying to."
 },
 "A MESSAGE BOTTLE": {
  "human": "The note inside says: \"If you find this, the water is still good at the north pier. Tell everyone.\" There's no date, so nobody knows if it's from before or after.",
  "visitor": "The hosts put words in glass, give them to the water, and trust it. We put ours in song and gave them to the sky. Both are ways of speaking to someone you will never meet."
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
  "human": "A white sheet on a pipe. In the second year of the war, someone carried it out toward a Visitor machine. Only the flag came back.",
  "visitor": "A host walked toward our machine carrying a pale cloth. The machine had no rule for pale cloth. We have written one since."
 },
 "A BENT MEDAL": {
  "human": "For Valor in the Defense of the Upper Districts. It's bent double, as if someone tried to snap it.",
  "visitor": "The hosts give metal to the ones who killed the most of us. Afterward, someone tried to break this one. We would like to know who."
 },
 "A FIELD RATION": {
  "human": "Still sealed, and probably still edible. The label says VICTORY.",
  "visitor": "The hosts packed food for a war that was over in a day. They are still eating it, in their holes."
 },
 "A BUS PASS": {
  "human": "Good for the month of the war, on Route 9, the one that ran past the shelter doors.",
  "visitor": "A token for a long machine that carried many hosts together on a fixed path. Thessa says it was like the Lamp. Except that it stopped, and people got off."
 },
 "A DOOR KEY": {
  "human": "No tag, and it fits nothing anyone has found. Operators try it in doors anyway.",
  "visitor": "The hosts locked small rooms away from each other. There are no locks on the Lamp. We have never had anywhere else to go."
 },
 "A NEON LETTER": {
  "human": "An \"O\" from a sign, and the rest of the word is gone. In Nine the bets are split between OPEN and HOPE.",
  "visitor": "Light trapped in glass and bent into a shape. From orbit, the night before, the hosts' cities were made of shapes like this, all saying something. We thought they were saying welcome."
 },
 "A SUBWAY MAP": {
  "human": "The red line ran forty meters down. The first shelter was one of its stations, and Nine still has the tiles.",
  "visitor": "A map of the tunnels under the city. The hosts already went underground a little, every day, long before the war. Perhaps that is why some of them survived it."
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
  "human": "The label says \"ROAD TRIP MIX — DON'T TAPE OVER.\" Song four is the one the Visitor rigs hum. Nobody likes to talk about that.",
  "visitor": "The children of the Lamp learned this song from the hosts' radio, eighty years out, and for many of us it was the first thing we ever sang. It was in the Greeting."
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
  "human": "A dead Visitor light. Crews pried these off downed machines during the war, and they kept glowing for a long time afterward.",
  "visitor": "Each Waker's lamp is lit from the lamp of one who died. This one went down with a landing party, and it is cold because no one was left to carry it home. A line of us ended here."
 },
 "A WOVEN NAME": {
  "human": "A strip of intricate cloth, sewn into the hull of a Visitor wreck. It looks like decoration.",
  "visitor": "It is a name. Not a word for a person: the person. Some of the rigs in the city now have a host's name woven in beside ours, and we are not sure who is doing it."
 },
 "A SLEEPING EGG": {
  "human": "Pale, warm, and slightly heavier than it looks. The science bay says it's alive. The council says to keep it locked up.",
  "visitor": "One of the sleepers, carried down in a lander to be the first born on the Second Shore. Four hundred thousand more are waiting in the holds, and the heaters are failing. This is why we go down."
 },
 "A STAR CHART": {
  "human": "Someone's hand-drawn backyard astronomy. After the war, they circled one point in red: the ship, which never sets now.",
  "visitor": "The hosts mapped their sky. A year before we arrived, one of them marked a new star with a question mark. It was our braking light. Someone down there saw us coming and wondered."
 },
 "A MOON ROCK": {
  "human": "From a museum, whose plaque says people flew to the moon and brought it back. The kids in Nine don't believe it.",
  "visitor": "The hosts went to their moon, and then they came home. They could have kept going, but they chose home. We did not understand that until we could not have it."
 },
 "A RED KITE": {
  "human": "A kite someone flew off a roof in the first spring after the war, while the sky was still brown. The line was cut.",
  "visitor": "We saw it from orbit, the only red thing for a thousand kilometers, and thought it was a signal. We answered it. Nobody saw our answer."
 },
 "A WEATHER VANE": {
  "human": "An iron rooster that points where the wind comes from. Lately the wind brings a pollen nobody can identify.",
  "visitor": "From orbit, the gray over the hosts' city is turning pale, a little more each year. We do not know what is growing. We are afraid to hope."
 }
};
// operator logs on the launch screen: your own side's, and now and then a line that reads either way
const LOGS = {
  human: [
    "LOG: THE COUNCIL SAYS THEY BOMBED US. GRANDMA SAYS THEY SANG FIRST.",
    "LOG: SCRUBBER 4 IS DOWN AGAIN. WE NEED COPPER.",
    "LOG: A VISITOR RIG HUMMED SONG FOUR OFF THE TAPE.",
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
    "LOG: THE HOLDS ARE COLDER. WE GO DOWN AGAIN.",
    "LOG: WE SANG BECAUSE WE COULD NOT WAIT.",
    "LOG: ANOTHER LAMP WENT COLD TONIGHT.",
    "LOG: THE HOSTS STILL SHOOT AT THE SONG.",
    "LOG: A HOST RIG CARRIED A MUSIC BOX PAST ME. I LET IT.",
    "LOG: THE ORBIT IS LOWER THAN LAST YEAR.",
    "LOG: THEIR TIDE STILL COMES IN TWICE A DAY.",
    "LOG: NO ONE ON THE LAMP HAS EVER TOUCHED GROUND.",
    "LOG: WE STILL WRITE THEM LETTERS. WE STILL DON'T SEND THEM.",
    "LOG: THE PALE FLOWERS LOOK LIKE HOME. THEY CANNOT BE.",
    "LOG: THE YELLOW WATCHERS OPEN THE DOOR, THEN SHOOT WHOEVER USES IT.",
    "LOG: WE SANG TO A WATCHER. IT DID NOT SING BACK."
  ],
  either: [
    'LOG: FLOWERS GROW BEST IN THE CRATERS.', 'LOG: SOME RIGS HUM WHEN THEY THINK NO ONE IS WATCHING.', 'LOG: THE GATES SOUND LIKE THUNDER WHEN THEY SHUT.',
    'LOG: FOUND A GARDEN ON A ROOF. LEFT IT ALONE.', 'LOG: THE BIRDS CAME BACK TO THE OVERPASS.', 'LOG: WE TRADE WHAT THE DEAD LEFT BEHIND.',
  ],
};
// the bots who appear in the lore fly for their own side (the rest pick either)
const LORE_SIDES = { Kade: 'human', Juno: 'human', Ixil: 'visitor', Thessa: 'visitor' };
module.exports = { RELIC_NOTES, LOGS, LORE_SIDES };
