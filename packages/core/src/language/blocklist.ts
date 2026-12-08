/** A content filter: no name may contain any of these (compared against the folded name). */
// prettier-ignore
export const OFFENSIVE: readonly string[] = [
  "fuck", "shit", "cunt", "dick", "cock", "piss", "twat", "slut", "whore", "bitch", "wank",
  "bollock", "turd", "tits", "penis", "vagina", "dildo", "porn", "rape",
  "nazi", "hitler", "kike", "chink", "gook", "spic", "coon", "negro", "nigg", "niga", "nigr",
  "fagg", "dyke", "tranny", "retard", "wetback", "cracker", "honky", "pedo", "molest", "incest",
  "genocide", "suicide", "murder", "bastard", "devil", "satan",
  "fart", "pussy", "bugger", "bloody", "jizz", "cumshot", "orgasm", "sperm",
  "phuk", "prick", "skank", "spunk", "scrot", "boobs", "kraut", "darkie", "raghead", "beaner",
  "redskin", "squaw", "injun", "pikey", "lesbo", "shemale",
];

/**
 * Whole-name matches to avoid, compared against the folded name: real places,
 * peoples and short common English words that would read as an ordinary word
 * or a place on our own map rather than a coined name, and short rude words and
 * slurs that are too common as syllables to filter as a part of a name.
 */
// prettier-ignore
export const JARRING: readonly string[] = [
  // Countries and regions
  "france", "spain", "italy", "greece", "turkey", "russia", "china", "india", "japan", "korea",
  "egypt", "libya", "sudan", "chad", "niger", "mali", "ghana", "togo", "benin", "gabon",
  "kenya", "uganda", "rwanda", "angola", "zambia", "malawi", "congo", "oman", "yemen", "qatar",
  "iran", "iraq", "syria", "jordan", "israel", "lebanon", "cyprus", "malta", "wales", "ireland",
  "scotland", "england", "britain", "norway", "sweden", "finland", "denmark", "iceland", "poland",
  "ukraine", "serbia", "croatia", "albania", "romania", "bulgaria", "hungary", "austria",
  "germany", "belgium", "holland", "estonia", "latvia", "lithuania", "belarus", "armenia",
  "georgia", "nepal", "bhutan", "burma", "laos", "vietnam", "thailand", "cambodia", "tibet",
  "mongolia", "taiwan", "malaysia", "singapore", "indonesia", "australia", "tonga", "samoa",
  "fiji", "canada", "mexico", "cuba", "haiti", "jamaica", "panama", "peru", "chile", "brazil",
  "bolivia", "ecuador", "colombia", "venezuela", "guyana", "uruguay", "paraguay", "argentina",
  "morocco", "algeria", "tunisia", "somalia", "eritrea", "ethiopia", "nigeria", "senegal",
  "gambia", "guinea", "liberia", "namibia", "botswana", "zimbabwe", "tanzania", "madagascar",
  "mauritius", "afghanistan", "pakistan", "bangladesh", "ceylon", "siam", "persia", "arabia",
  "anatolia", "siberia", "manchuria", "lapland", "bavaria", "saxony", "prussia", "bohemia",
  "moravia", "silesia", "galicia", "catalonia", "andalusia", "brittany", "normandy", "burgundy",
  "provence", "gascony", "aquitaine", "flanders", "tuscany", "lombardy", "sicily", "sardinia",
  "corsica", "crete", "rhodes", "texas", "florida", "alaska", "hawaii", "ohio", "utah",
  "nevada", "oregon", "idaho", "iowa", "maine", "kansas", "arizona", "montana", "dakota",
  "kentucky", "virginia", "carolina", "indiana", "illinois", "michigan", "missouri",
  // Cities and towns
  "paris", "london", "rome", "madrid", "lisbon", "berlin", "vienna", "prague", "warsaw", "moscow",
  "kiev", "athens", "cairo", "tunis", "lagos", "accra", "nairobi", "delhi", "mumbai", "beijing",
  "tokyo", "seoul", "manila", "hanoi", "bangkok", "jakarta", "sydney", "perth", "auckland",
  "toronto", "ottawa", "boston", "chicago", "denver", "dallas", "houston", "miami", "seattle",
  "lima", "quito", "bogota", "havana", "oslo", "stockholm", "helsinki", "dublin", "belfast",
  "glasgow", "leeds", "york", "bath", "dover", "derby", "oxford", "cambridge", "bristol",
  "exeter", "norwich", "ipswich", "chester", "lincoln", "durham", "carlisle", "preston",
  "salford", "reading", "windsor", "eton", "luton", "slough", "crewe", "hull", "rugby", "ely",
  "venice", "milan", "turin", "genoa", "naples", "florence", "verona", "pisa", "siena",
  "lyon", "nice", "lille", "nantes", "rennes", "tours", "metz", "nancy", "rouen", "caen",
  "munich", "hamburg", "bremen", "cologne", "dresden", "leipzig", "essen", "bonn", "ulm",
  "geneva", "zurich", "basel", "bern", "antwerp", "ghent", "bruges", "brussels", "amsterdam",
  "babylon", "ur", "troy", "sparta", "thebes", "corinth", "delphi", "carthage", "nineveh",
  "damascus", "baghdad", "tehran", "kabul", "lahore", "karachi", "dhaka", "colombo",
  // Seas, rivers, mountains
  "baltic", "adriatic", "aegean", "atlantic", "pacific", "arctic", "caspian", "tyrrhenian",
  "thames", "severn", "trent", "mersey", "tyne", "tweed", "avon", "exe", "dee", "nile",
  "rhine", "rhone", "seine", "loire", "danube", "volga", "elbe", "oder", "tiber", "po",
  "ganges", "indus", "yangtze", "mekong", "amazon", "zambezi",
  "alps", "andes", "urals", "rockies", "pyrenees", "apennines", "carpathians", "himalayas",
  "everest", "olympus", "etna", "vesuvius", "sinai", "ararat", "fuji", "kilimanjaro",
  // Peoples and languages
  "english", "french", "spanish", "german", "dutch", "swiss", "irish", "scots", "welsh",
  "cornish", "greek", "roman", "latin", "celt", "celts", "gaul", "gauls", "goth", "goths",
  "frank", "franks", "saxon", "saxons", "angle", "angles", "jute", "jutes", "norse", "viking",
  "vikings", "dane", "danes", "slav", "slavs", "hun", "huns", "turk", "turks", "tatar",
  "mongol", "mongols", "persian", "arab", "arabs", "jew", "jews", "copt", "copts", "berber",
  "berbers", "zulu", "xhosa", "masai", "hausa", "yoruba", "igbo", "maori", "inuit", "sioux",
  "cherokee", "apache", "navajo", "aztec", "aztecs", "maya", "mayan", "inca", "incas", "hindu",
  "sikh", "thai", "khmer", "tamil", "hebrew", "sanskrit", "basque", "magyar", "finn", "finns",
  "lapp", "lapps", "pict", "picts", "scot", "briton", "britons", "iberian", "etruscan",
  // Common short English words
  "the", "and", "for", "you", "all", "any", "can", "her", "was", "one", "our", "out", "day",
  "get", "has", "him", "his", "how", "man", "new", "now", "old", "see", "two", "way", "who",
  "boy", "did", "its", "let", "put", "say", "she", "too", "use", "dad", "mom", "sir", "yes",
  "bad", "big", "cat", "dog", "eat", "end", "far", "fun", "god", "gun", "hot", "ice", "job",
  "key", "law", "lie", "low", "map", "mix", "nor", "oil", "pay", "pen", "pet", "pie", "pig",
  "pot", "red", "rid", "run", "sad", "sea", "sit", "sky", "sun", "tax", "tea", "ten", "tie",
  "top", "toy", "try", "war", "wet", "win", "wow", "zoo", "ant", "arm", "art", "bag", "bat",
  "bed", "bee", "bit", "box", "bus", "cap", "car", "cow", "cup", "cut", "dig", "ear", "egg",
  "eye", "fan", "fat", "fit", "fix", "fly", "fox", "gap", "gas", "hat", "hen", "hit", "hop",
  "ink", "jam", "jar", "jaw", "joy", "kid", "leg", "lid", "lip", "log", "mad", "mud", "mug",
  "nap", "net", "nut", "owl", "pan", "pin", "pit", "rat", "rib", "rug", "sew", "sip",
  "tin", "tip", "toe", "tub", "van", "vet", "web", "wig", "yak", "yam", "zip", "love", "hate",
  "home", "town", "city", "king", "queen", "lord", "lady", "road", "street", "field", "river",
  "mount", "castle", "tower", "bridge", "island", "forest", "village", "harbour", "market",
  // Short rude words and slurs, only bad as a whole name
  "paki", "nig", "jap", "fag", "fagot", "wog", "wop", "yid", "spik", "dago", "gypo", "abo",
  "boong", "sambo", "spaz", "mong", "homo", "fuk", "fuc", "fuq", "kunt", "dik", "kok", "cok",
  "anus", "anal", "arse", "ass", "butt", "bum", "cum", "kum", "sex", "sexy", "tit", "titi",
  "titty", "boob", "nob", "knob", "dong", "pube", "pubes", "semen", "hore", "horny", "nude",
  "poo", "poop", "pee", "wee", "crap", "shat", "puke", "damn", "hell", "slag", "tart",
];
