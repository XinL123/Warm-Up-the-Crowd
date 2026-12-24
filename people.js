/* Who is who in the crowd.
 *
 * JELLY_FEELINGS decide the colour inside a person. A feeling belongs to a
 * temperature (warm = high spirits, cool = calm or sad, neutral = even and
 * quiet) and lists the hues it may use, as degrees on the colour wheel
 * (0 red, 30 orange, 50 yellow, 120 green, 180 aqua, 220 blue, 270 violet, 330 pink).
 * Each person takes ONE of those hues, chosen so that people standing near
 * each other get different ones, and their four paints are close relatives of
 * it. Mixing only near relatives is what keeps the colour clean: mud comes
 * from mixing opposite hues.
 *   hues    the hues this feeling may use
 *   sat     how vivid (0 grey .. 1 full)
 *   light   how light (0.5 strong .. 0.9 pale)
 *   spread  how far a person's paints wander from their hue, in degrees
 *   flow    how fast the paint drifts
 *
 * Each JELLY_PEOPLE entry describes one person in the drawing:
 *   at       a point on their body, in drawing pixels (the drawing is 941 x 1672)
 *   who      a note for us about who they are; not shown anywhere yet
 *   feeling  a name from JELLY_FEELINGS
 *   hue      optional: force this person's hue instead of letting it be chosen
 *   mood     how they feel under the finger: soft | shy | ticklish | stiff | bouncy | sleepy
 *   sound    what leaks out when touched: pluck | music | tinny | phone | shutter | sip | paper | bell
 *
 * Anyone not listed here gets a feeling picked automatically (see crowd.js).
 */
(() => {
  window.JELLY_FEELINGS = {
    // warm
    elated:  { hues: [52, 38, 24, 10, 354, 336], sat: 0.96, light: 0.68, spread: 22, flow: 1.5 },   // yellow, amber, orange, coral, red, hot pink
    tender:  { hues: [346, 326, 14, 30, 46],     sat: 0.90, light: 0.80, spread: 18, flow: 0.9 },   // rose, pink, peach, apricot, butter
    // cool
    calm:    { hues: [168, 186, 202, 148, 216],  sat: 0.62, light: 0.74, spread: 20, flow: 0.6 },   // mint, aqua, sky, green, blue
    sad:     { hues: [222, 238, 206, 252],       sat: 0.55, light: 0.67, spread: 14, flow: 0.4 },   // blue, indigo, steel, blue-violet
    dreamy:  { hues: [264, 282, 246, 300],       sat: 0.72, light: 0.77, spread: 20, flow: 0.8 },   // violet, purple, periwinkle, orchid
    // neither
    neutral: { hues: [40, 212, 105, 18, 275, 178], sat: 0.30, light: 0.86, spread: 12, flow: 0.5 }, // pale sand, mist, sage, shell, lilac-grey, sea-glass
  };

  window.JELLY_PEOPLE = [
    // music
    { at: [344, 90], who: 'headphones on, sunglasses up: somewhere else entirely', feeling: 'dreamy', mood: 'bouncy', sound: 'music' },
    { at: [635, 668], who: 'big headphones, the same song again', feeling: 'sad', mood: 'bouncy', sound: 'music' },
    { at: [124, 1100], who: 'one earbud in, half asleep', feeling: 'calm', mood: 'sleepy', sound: 'tinny' },
    { at: [540, 1319], who: 'cat-ear earmuffs, easily delighted', feeling: 'elated', mood: 'ticklish', sound: 'tinny' },

    // phones
    { at: [167, 179], who: 'round glasses, hat, phone held up: checking the route', feeling: 'neutral', mood: 'stiff', sound: 'phone' },
    { at: [183, 425], who: 'rereading one message', feeling: 'sad', mood: 'shy', sound: 'phone' },
    { at: [283, 514], who: 'filming everything', feeling: 'elated', mood: 'ticklish', sound: 'phone' },
    { at: [586, 912], who: 'big curls, sunglasses, mid-selfie', feeling: 'elated', mood: 'bouncy', sound: 'phone' },
    { at: [827, 899], who: 'wide hat and an earring, texting slowly', feeling: 'calm', mood: 'soft', sound: 'phone' },
    { at: [599, 1186], who: 'smiling at the screen', feeling: 'tender', mood: 'bouncy', sound: 'phone' },

    // things carried
    { at: [863, 662], who: 'camera round the neck, still looking for the shot', feeling: 'neutral', mood: 'soft', sound: 'shutter' },
    { at: [493, 1074], who: 'cap and a cold drink', feeling: 'calm', mood: 'soft', sound: 'sip' },
    { at: [880, 156], who: 'behind a newspaper', feeling: 'neutral', mood: 'stiff', sound: 'paper' },
    { at: [708, 358], who: 'handbag, on the way somewhere nice', feeling: 'elated', mood: 'soft', sound: 'pluck' },
    { at: [104, 1576], who: 'tote bag, groceries', feeling: 'neutral', mood: 'soft', sound: 'paper' },
    { at: [378, 1599], who: 'backpack, first day', feeling: 'tender', mood: 'stiff', sound: 'pluck' },
    { at: [633, 1603], who: 'satchel across the chest', feeling: 'neutral', mood: 'soft', sound: 'pluck' },

    // hats and hair
    { at: [343, 836], who: 'beret and a huge scarf, always cold', feeling: 'tender', mood: 'sleepy', sound: 'pluck' },
    { at: [800, 446], who: 'sun hat, thinking about the sea', feeling: 'calm', mood: 'sleepy', sound: 'pluck' },
    { at: [851, 1569], who: 'santa hat in the wrong month', feeling: 'elated', mood: 'bouncy', sound: 'bell' },
    { at: [804, 1156], who: 'long braid, patient', feeling: 'calm', mood: 'soft', sound: 'pluck' },
    { at: [866, 1352], who: 'bucket hat pulled low', feeling: 'sad', mood: 'shy', sound: 'pluck' },
    { at: [103, 1374], who: 'warm beanie, warm thoughts', feeling: 'tender', mood: 'sleepy', sound: 'pluck' },
    { at: [675, 1047], who: 'pom-pom beanie', feeling: 'elated', mood: 'ticklish', sound: 'bell' },
    { at: [135, 592], who: 'cap on straight', feeling: 'neutral', mood: 'stiff', sound: 'pluck' },
    { at: [68, 305], who: 'a cloud of hair', feeling: 'elated', mood: 'bouncy', sound: 'pluck' },
    { at: [445, 255], who: 'two hair buns', feeling: 'elated', mood: 'bouncy', sound: 'pluck' },
    { at: [650, 519], who: 'curls and a pom-pom', feeling: 'tender', mood: 'ticklish', sound: 'pluck' },
    { at: [340, 350], who: 'a flower tucked on top', feeling: 'tender', mood: 'soft', sound: 'pluck' },
    { at: [323, 1311], who: 'flower on the hat brim', feeling: 'calm', mood: 'soft', sound: 'pluck' },
    { at: [103, 885], who: 'a bow, tied twice', feeling: 'tender', mood: 'ticklish', sound: 'pluck' },
    { at: [516, 350], who: 'flat cap', feeling: 'neutral', mood: 'stiff', sound: 'pluck' },

    // glasses
    { at: [425, 136], who: 'round glasses under a cap', feeling: 'calm', mood: 'soft', sound: 'pluck' },
    { at: [414, 1170], who: 'round glasses, reading the crowd', feeling: 'neutral', mood: 'stiff', sound: 'pluck' },
    { at: [54, 418], who: 'spiral glasses, curious', feeling: 'dreamy', mood: 'ticklish', sound: 'pluck' },
    { at: [437, 567], who: 'sunglasses pushed up, unbothered', feeling: 'neutral', mood: 'stiff', sound: 'pluck' },
    { at: [282, 1054], who: 'sunglasses, pretending not to look', feeling: 'neutral', mood: 'stiff', sound: 'pluck' },

    // quiet ones
    { at: [45, 197], who: 'half hidden, hand to the face', feeling: 'sad', mood: 'shy', sound: 'pluck' },
    { at: [619, 183], who: 'whispering to nobody', feeling: 'dreamy', mood: 'shy', sound: 'pluck' },
    { at: [759, 206], who: 'cap over the eyes, dozing', feeling: 'calm', mood: 'sleepy', sound: 'pluck' },
    { at: [435, 694], who: 'small, under a big beanie', feeling: 'sad', mood: 'shy', sound: 'pluck' },
  ];
})();

/* The collage's band: what is cut from paper on each person. voices.js plays it:
   sun = marimba bass, hill = marimba, wave = paper swell, moon = music box, bird = flute,
   tulip = pizzicato, leaf / branch = kalimba. Anyone not listed is plain paper: a scissor snip. */
window.JELLY_PARTS = {
  sun: [[75, 335], [168, 193], [437, 567], [843, 640], [193, 786], [530, 780], [103, 1374], [590, 1190], [675, 1080], [866, 1352], [475, 1468], [690, 1443], [851, 1569], [633, 1603]],
  hill: [[425, 136], [540, 131], [406, 439], [907, 372], [124, 1100], [45, 1238], [905, 155]],
  moon: [[217, 300], [586, 912], [282, 1054], [804, 1156]],
  wave: [[340, 350], [865, 271], [650, 519], [635, 668], [44, 711], [213, 1198], [261, 1485]],
  bird: [[445, 255], [800, 446], [135, 592], [103, 885], [414, 1170]],
  tulip: [[637, 278], [183, 425], [552, 464], [291, 668], [719, 797], [323, 1311]],
  leaf: [[326, 226], [343, 836], [540, 1319], [104, 1576]],
  branch: [[670, 140], [542, 218], [516, 350], [44, 520], [283, 514], [429, 975], [41, 1023], [889, 1060], [740, 1271]],
};
