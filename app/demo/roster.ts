/*
 * The names the demo is made from. Every name here is invented: the people,
 * the companies, the associations and the streets. app/demo/plan.ts puts
 * them together with a seeded random number generator, so the same lists
 * always make the same company.
 */

/** A random number generator that gives the same numbers for the same seed. */
export interface Random {
  /** A number from 0 up to, and not including, 1. */
  next(): number;

  /** A whole number from low through high. */
  between(low: number, high: number): number;

  /** One item of a list. */
  pick<T>(items: T[]): T;

  /** The items of a list in a new order. The list given is left as it is. */
  shuffled<T>(items: T[]): T[];
}

/** A generator for a seed. The arithmetic is the public domain mulberry32. */
export function seeded(seed: number): Random {
  let state = seed >>> 0;

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;

    let mixed = state;

    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);

    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };

  const between = (low: number, high: number): number => low + Math.floor(next() * (high - low + 1));

  return {
    next,
    between,
    pick: (items) => items[between(0, items.length - 1)],

    shuffled: (items) => {
      const copy = [...items];

      for (let at = copy.length - 1; at > 0; at -= 1) {
        const other = between(0, at);

        [copy[at], copy[other]] = [copy[other], copy[at]];
      }

      return copy;
    },
  };
}

function words(text: string): string[] {
  return text.trim().split(/\s+/);
}

/** First names for the customers' contacts and the crews. */
export const FIRST_NAMES = words(`
  Abel Adele Alma Amos Anika Arlo Basil Beatrix Bennett Blanca Bruno Calla Cedric Celia Clive Cora Dalia Darius
  Della Dexter Edith Elias Elsa Emmett Esme Ezra Fabian Faye Felix Flora Gideon Greta Hale Hattie Hugo Ida Imani
  Ines Ivo Jalen Joanna Jonas Josie Kai Keira Lars Leona Linus Lottie Luca Mabel Malik Marek Mina Nadia Nico Noor
  Odessa Omar Opal Orson Paloma Pearl Quentin Ramona Reuben Rosa Rufus Sable Selma Silas Soren Tamsin Thea Tobin
  Una Vera Vikram Wanda Wendell Willa Xavier Yara Zane Zora
`);

/** Family names for the households. Each is used for one household, so each has its own email domain. */
export const FAMILY_NAMES = words(`
  Abernathy Ackroyd Alderton Amesbury Arkwright Ashcombe Atwater Averill Bainbridge Ballantine Barlow Bascombe
  Beckett Bellamy Birchall Blackwood Blakeley Bramwell Brightman Broadbent Calloway Carrow Cavendish Chadwick
  Chilcott Claybourne Colthurst Corbin Cranfield Crosswell Dalloway Danforth Darrow Daventry Delacroix Denholm
  Dunmore Eastlake Eddington Ellery Elmhurst Fairbanks Fallowfield Farrow Fenwick Finchley Fontaine Galloway
  Garrick Gladwell Glenister Goodwin Greaves Hadley Halloran Harcourt Hargrove Hartwell Hathaway Hawthorne
  Hollis Holloway Huxley Ingram Ives Jardine Kendrick Kensley Kingsley Kirkwood Lachance Lambourne Langford
  Larkin Lathrop Leighton Lockhart Lovell Lyndon Mallory Marchetti Marlowe Mayfield Merrick Merriweather Milbank
  Montrose Moorcroft Nettleton Newbold Northcott Oakhurst Odell Okonjo Ormsby Osgood Pemberton Penhale Pettigrew
  Pickering Prescott Quimby Radcliffe Rainier Ravenel Redfern Renshaw Rockwell Rosenthal Rowntree Rutledge
  Sandoval Sedgwick Selwyn Shackleford Sheffield Sinclair Somerset Southgate Stanhope Sterling Stockwell
  Sutherland Tamayo Tennant Thackeray Thornbury Tilford Townsend Trevelyan Underhill Upton Valdivia Vandermeer
  Varley Wainwright Wakefield Waverly Weatherby Westbrook Whitcombe Whitlock Wickham Winslow Woodruff Wycliffe
  Yardley Yarrow Zamora Abbington Aldous Ansley Appleby Arden Ashworth Babcock Barrowman Bexley Bickford
  Blanchard Bosworth Brannigan Burnside Caldwell Carmichael Chatham Clifton Coburn Cromwell Dashwood Dempsey
  Dorrance Drummond Easterbrook Elsworth Faulkner Fennimore Fitzwilliam Gainsford Gentry Grantham Haverford
  Hemsworth Kettering Lancaster Maddox Marwood Pennington Ridgeway Stratton Thornhill Wexford Winterbourne
`);

/** The first half of a street's name. */
export const STREET_NAMES = words(`
  Palmetto Heron Cypress Magnolia Egret Mangrove Sabal Pelican Ibis Osprey Sandbar Driftwood Seagrape Coquina
  Tarpon Hibiscus Jasmine Oleander Banyan Laurel Wisteria Saltgrass Mockingbird Sandpiper Kingfisher Limewood
  Tamarind Gardenia Bougainvillea Plumeria Starfish Sawgrass Moonflower Bluewater Shellmound Fernbank Ridgeline
  Stillwater Longleaf Whitecap
`);

/** The second half of a street's name. */
export const STREET_KINDS = ["Avenue", "Street", "Lane", "Court", "Drive", "Way", "Road", "Place", "Terrace"];

/** Postal codes of the area the company works in. */
export const POSTAL_CODES = words(`
  33602 33603 33604 33605 33606 33607 33609 33610 33611 33612 33613 33614 33615 33616 33617 33618 33624 33625
  33626 33629 33634 33647
`);

export const CITY = "Tampa";
export const REGION = "FL";
export const COUNTRY = "United States";

/** A company that is a customer, with the title of the person the crews deal with. */
export interface RosterCompany {
  name: string;

  /** The email domain, without ".test". */
  domain: string;
  title: string;
}

/** The businesses among the customers. Each has one property. */
export const BUSINESSES: RosterCompany[] = [
  { name: "Harbor Point Condominiums", domain: "harborpoint", title: "Property Manager" },
  { name: "Florida Avenue Dental", domain: "floridaavenuedental", title: "Office Manager" },
  { name: "Oak Street Preschool", domain: "oakstreetpreschool", title: "Director" },
  { name: "Riverbend Office Park", domain: "riverbendpark", title: "Facilities Manager" },
  { name: "Seventh Avenue Cafe", domain: "seventhavenuecafe", title: "Owner" },
  { name: "Larkmere Veterinary Clinic", domain: "larkmerevet", title: "Practice Manager" },
  { name: "Quillby Bookshop", domain: "quillbybooks", title: "Owner" },
  { name: "Saltgrass Yoga Studio", domain: "saltgrassyoga", title: "Owner" },
  { name: "Tidewell Family Pharmacy", domain: "tidewellpharmacy", title: "Manager" },
  { name: "Brindlewood Bakery", domain: "brindlewoodbakery", title: "Owner" },
  { name: "Copperleaf Eye Care", domain: "copperleafeye", title: "Office Manager" },
  { name: "Marrowstone Storage", domain: "marrowstonestorage", title: "Site Manager" },
  { name: "Fenwater Montessori", domain: "fenwatermontessori", title: "Director" },
  { name: "Pinecrest Chapel", domain: "pinecrestchapel", title: "Administrator" },
  { name: "Glasswing Art Supply", domain: "glasswingart", title: "Owner" },
  { name: "Halyard Marine Repair", domain: "halyardmarine", title: "Service Manager" },
  { name: "Sunmeadow Senior Living", domain: "sunmeadowliving", title: "Facilities Manager" },
  { name: "Ospreyfield Physical Therapy", domain: "ospreyfieldpt", title: "Office Manager" },
  { name: "Wrenhouse Inn", domain: "wrenhouseinn", title: "Innkeeper" },
  { name: "Dovetail Cabinet Works", domain: "dovetailcabinets", title: "Owner" },
];

/** The homeowner associations among the customers. Each has three properties. */
export const ASSOCIATIONS: RosterCompany[] = [
  { name: "Egret Landing Homeowners Association", domain: "egretlanding", title: "Community Manager" },
  { name: "Sabal Ridge Homeowners Association", domain: "sabalridge", title: "Board President" },
  { name: "Mangrove Cove Homeowners Association", domain: "mangrovecove", title: "Community Manager" },
  { name: "Pelican Walk Homeowners Association", domain: "pelicanwalk", title: "Board Treasurer" },
  { name: "Coquina Shores Homeowners Association", domain: "coquinashores", title: "Community Manager" },
  { name: "Banyan Hollow Homeowners Association", domain: "banyanhollow", title: "Board President" },
  { name: "Driftwood Commons Homeowners Association", domain: "driftwoodcommons", title: "Community Manager" },
  { name: "Longleaf Preserve Homeowners Association", domain: "longleafpreserve", title: "Board Secretary" },
  { name: "Stillwater Bend Homeowners Association", domain: "stillwaterbend", title: "Community Manager" },
  { name: "Whitecap Villas Homeowners Association", domain: "whitecapvillas", title: "Board President" },
];

/** What an association's three properties are called. */
export const ASSOCIATION_PLACES = ["Front entrance", "Clubhouse", "Pool and park"];

/** What a crew needs to know to get in. A household without one has no access note. */
export const ACCESS_NOTES = [
  "Gate code 2468.",
  "A dog is in the yard. Close the gate behind you.",
  "Park on the street, not in the drive.",
  "The side gate sticks. Lift and push.",
  "Key for the back gate is under the blue pot.",
  "Use the side gate on the left of the house.",
  "Gate code 7731. Latch it when you leave.",
  "Knock first: the owner works nights.",
];

/** What the office tells the crew on a single job. */
export const INSTRUCTIONS = [
  "Bag the clippings.",
  "Skip the bed by the back fence.",
  "Mind the new sod by the walk.",
  "Haul the cuttings away.",
  "The customer will be home: knock when you arrive.",
  "Leave the bags at the curb for pickup.",
];

/** What a crew wrote after a visit. */
export const CREW_NOTES = [
  "Gate was left open when we arrived. Closed it on the way out.",
  "Sprinkler head by the drive is broken. Told the customer.",
  "Back lawn was too wet to mow. Did the front and the sides.",
  "Customer asked us to skip the bed by the mailbox next time.",
  "Found a wasp nest in the hedge by the fence. Worked around it.",
  "Dog was out. Customer brought it in before we started.",
  "Trimmed the low branch over the walk while we were here.",
  "Fire ants near the back corner. Marked the spot with a flag.",
  "Car was parked on the grass strip. Mowed around it.",
  "Bagged the clippings as asked.",
  "Edging along the drive needed a second pass.",
  "New sod by the walk is taking. Kept the mower off it.",
];

/** What a customer wrote when asking for a visit. */
export const REQUEST_NOTES = [
  "The hedges along the front walk have grown over it. Could you trim them before the weekend?",
  "We have family coming. Could the yard be cleaned up before they arrive?",
  "One of the sprinkler zones is not coming on. Please have a look.",
  "The beds by the porch need fresh mulch.",
];

/** A crew member who has no demo sign-in. */
export const CREW_PEOPLE = [
  "Dario Fuentes",
  "Marcus Bell",
  "Luis Ortega",
  "Tyrell Banks",
  "Colm Reilly",
  "Emeka Obi",
  "Pavel Novak",
];

/** The second person of the office, who has no demo sign-in. */
export const OFFICE_PERSON = "Renata Cole";
