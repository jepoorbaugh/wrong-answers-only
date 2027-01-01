import type { Phrase, RoomSettings } from "./types";

const RAW_BANK: readonly [string, string, string][] = [
  ["Movie", "I. B. B.", "I'll be back"],
  ["Movie", "M. the F. be with Y.", "May the Force be with you"],
  ["Movie", "I. S. D. P.", "I see dead people"],
  ["Movie", "S. M. the M.", "Show me the money"],
  ["Movie", "W. S. S.", "Why so serious?"],
  ["Movie", "H. L. V. B.", "Hasta la vista, baby"],
  ["Movie", "I. am Y. F.", "I am your father"],
  ["Movie", "Y. C. H. the T.", "You can't handle the truth"],
  ["Movie", "G. A. M. M. D.", "Go ahead, make my day"],
  ["Movie", "Y. H. M. at H.", "You had me at hello"],
  ["Movie", "T. N. C. in B.", "There's no crying in baseball"],
  ["Movie", "L. is like a B. of C.", "Life is like a box of chocolates"],
  ["Movie", "I. F. the N. the N. for S.", "I feel the need, the need for speed"],
  ["Movie", "D. or D. N. there is N. T.", "Do or do not. There is no try"],
  ["Movie", "A. L. T. A. in a G. F. F. A.", "A long time ago in a galaxy far, far away"],
  ["Movie", "Y. T. to M.", "You talkin' to me?"],
  ["Movie", "T. N. P. like H.", "There's no place like home"],
  ["Movie", "I. T. K. O. T. W.", "I'm the king of the world"],
  ["Movie", "F. M. D. I. D. G. a D.", "Frankly, my dear, I don't give a damn"],
  [
    "Movie",
    "the F. R. of F. C. is Y. D. N. T. about F. C.",
    "The first rule of Fight Club is you do not talk about Fight Club",
  ],
  ["Song", "L. it B.", "Let it be"],
  ["Song", "H. C. the S.", "Here comes the sun"],
  ["Song", "I. W. A. L. Y.", "I will always love you"],
  ["Song", "W. are the C.", "We are the champions"],
  ["Song", "D. S. B.", "Don't stop believin'"],
  ["Song", "S. to H.", "Stairway to heaven"],
  ["Song", "B. J. is N. M. L.", "Billie Jean is not my lover"],
  ["Song", "I. C. G. N. S.", "I can't get no satisfaction"],
  ["Song", "J. I. A. F. W. ", "Jolene is a fine woman"],
  ["Song", "T. E. O. T. H.", "Total eclipse of the heart"],
  ["Quote", "I. H. a D.", "I have a dream"],
  ["Quote", "T. B. or N. to B.", "To be or not to be"],
  ["Quote", "E. M. D. W.", "Elementary, my dear Watson"],
  ["Quote", "N. M. is an I.", "No man is an island"],
  ["Quote", "the O. T. W. H. to F. is F. I.", "The only thing we have to fear is fear itself"],
  ["Quote", "A. N. W. Y. C. C. D. for Y.", "Ask not what your country can do for you"],
  ["Quote", "the P. is M. than the S.", "The pen is mightier than the sword"],
  ["Quote", "B. I. I. T. E. O. T. B.", "Beauty is in the eye of the beholder"],
  ["Quote", "A. P. I. W. A. T. W.", "A picture is worth a thousand words"],
  ["Bible", "J. W.", "Jesus wept"],
  ["Bible", "the L. is my S.", "The Lord is my shepherd"],
  ["Bible", "F. G. so L. the W.", "For God so loved the world"],
  ["Bible", "I. can D. all T. through C.", "I can do all things through Christ"],
  ["Bible", "B. are the P. in H.", "Blessed are the pure in heart"],
  ["Bible", "the T. shall S. Y. F.", "The truth shall set you free"],
  ["Bible", "L. Y. N. A. Y.", "Love your neighbor as yourself"],
  ["Sports", "J. D. N. G. U.", "Just do not give up"],
  ["Sports", "T. O. is N. O.", "The offense is not optional"],
  ["Sports", "H. R. is H. R.", "Home run is home run"],
  ["Sports", "G. T. the G.", "Go to the game"],
  ["General", "R. when Y. can. A. when Y. M.", "Roll when you can. And when you must"],
  ["General", "B. the C.", "Break the code"],
  ["General", "T. M. the M.", "The more the merrier"],
  ["General", "E. is B. than P.", "Easy is better than perfect"],
  ["General", "W. there's a W. there's a W.", "Where there's a will, there's a way"],
];

export const BANK: Phrase[] = RAW_BANK.map(([category, initials, answer], i) => ({
  id: `b${i}`,
  category,
  initials,
  answer,
}));

export function chooseDeck(settings: Pick<RoomSettings, "category">, custom: Phrase[]): Phrase[] {
  let pool = [...BANK, ...(custom || [])];
  if (settings.category && settings.category !== "All") {
    pool = pool.filter((p) => p.category === settings.category);
  }
  return pool;
}
