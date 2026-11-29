import { todo } from 'node:test';
import { User, Opportunity, SignUp, Badge, Organization, Member, Quote } from '../types';

const countSignupsForCause = (
  cause: string,
  data: { signups: SignUp[]; opportunities: Opportunity[] }
) => {
  return data.signups.filter((su) => {
    const opp = data.opportunities.find((o) => o.id === su.opportunityId);
    return opp?.causes?.includes(cause);
  }).length;
};

/**
 * Helper function to find a user's rank based on their points
 * @param data - Object containing user data with points
 * @returns The user's rank (1-based, where 1 is the highest points)
 */
export const findRank = (data: { points: number; users?: User[] }): number => {
  // If users array is provided, use it; otherwise use initialStudents
  const allUsers = data.users || [];

  // Sort users by points in descending order
  const sortedUsers = [...allUsers].sort((a, b) => b.points - a.points);

  // Find the rank of the user with the given points
  const rank = sortedUsers.findIndex((user) => user.points === data.points) + 1;

  // If user not found, return a high rank (not in top 10)
  return rank > 0 ? rank : 999;
};

export const initialBadges: Badge[] = [
  {
    id: 'first-volunteer',
    name: 'First Step',
    description: 'Signed up for your first opportunity!',
    icon: '/badges/first-volunteer.webp',
    threshold: (d) => d.signUpCount >= 1,
  },
  {
    id: 'point-novice',
    name: 'Point Novice',
    description: 'Earned over 20 points.',
    icon: '/badges/point-novice.webp',
    threshold: (d) => d.points > 20,
  },
  {
    id: 'point-adept',
    name: 'Point Adept',
    description: 'Earned over 50 points.',
    icon: '/badges/point-adept.webp',
    threshold: (d) => d.points > 50,
  },
  {
    id: 'point-master',
    name: 'Point Master',
    description: 'Earned over 100 points.',
    icon: '/badges/point-master.webp',
    threshold: (d) => d.points > 100,
  },
  {
    id: 'serial-volunteer',
    name: 'Serial Volunteer',
    description: 'Signed up for 3+ opportunities.',
    icon: '/badges/serial-volunteer.png',
    threshold: (d) => d.signUpCount >= 3,
  },
  {
    id: 'community-pillar',
    name: 'Community Pillar',
    description: 'Signed up for 5+ opportunities.',
    icon: '/badges/community-pillar.webp',
    threshold: (d) => d.signUpCount >= 5,
  },
  {
    id: 'social-butterfly',
    name: 'Social Butterfly',
    description: 'Made 3+ friends.',
    icon: '/badges/social-butterfly.webp',
    threshold: (d) => d.friendsCount >= 3,
  },
  {
    id: 'networker',
    name: 'Super Networker',
    description: 'Made 5+ friends.',
    icon: '/badges/networker.webp',
    threshold: (d) => d.friendsCount >= 5,
  },
  {
    id: 'eco-warrior',
    name: 'Eco Warrior',
    description: 'Volunteered for 2+ environmental events.',
    icon: '/badges/eco-warrior.webp',
    threshold: (d) => countSignupsForCause('Environment & Sustainability', d) >= 2,
  },
  {
    id: 'community-champion',
    name: 'Hunger Hero',
    description: 'Volunteered for 2+ food security events.',
    icon: '/badges/community-champion.webp',
    threshold: (d) => countSignupsForCause('Food Security and Hunger Relief', d) >= 2,
  },
  {
    id: 'top-ten',
    name: 'Top Ten',
    description: 'Ranked top ten on leaderboard.',
    icon: '/badges/top-ten.webp',
    threshold: (d) => findRank(d) <= 10,
  },
];

export const ourTeam: Member[] = [
 {
    id: 14,
    name: 'Ailin Chen',
    picture: './team_pic/ailin.webp',
    hometown: 'Bay Area, CA',
    study: 'ILR \'27',
    campusOrgs: ['AAIV', 'Cornell Political Union', 'Prep'],
    favoriteService:
      'Through Prison Express, I was able to view artwork created by incarcerated youth and write letters in response. It\'s a powerful way to connect with them, offer encouragement, and create a sense of shared humanity through art and words.',
    role: 'Marketing Advisor',
    team: 'Student Advisory Board',
  },
  {
    id: 283,
    name: 'Alex Del Rosario',
    picture: './team_pic/alex.webp',
    hometown: 'Queens, NY',
    study: 'ILR \'28',
    campusOrgs: ['PAD', 'CIPEC', 'ACLU', 'CFA', 'Cornell Catholic'],
    favoriteService: "Volunteering for my friend's Indonesian Food Bazaar event and bringing together members of my community to celebrate Indonesian culture!",
    role: 'Marketing Manager',
    team: 'Leadership',
    subteam: 'Marketing',
  },
  {
    id: 93,
    name: 'Arianna Hsu',
    picture: './team_pic/arianna.webp',
    hometown: 'Bay Area, CA',
    study: 'ISST \'28',
    campusOrgs: ['Cru', 'Hack4Impact'],
    favoriteService: "My favorite community service experience is teaching elementary school students music and seeing how proud they are when they can play the songs they love!",
    role: 'Technical Advisor',
    team: 'Student Advisory Board',
  },
  {
    id: 3,
    name: 'Benjamin Chen',
    picture: './team_pic/ben.webp',
    hometown: 'Long Beach, CA',
    study: 'Bio \'27',
    campusOrgs: ['TASA', 'KDSAP', 'HEART'],
    favoriteService:
      'Volunteering with HEART to teach elementary school students about health has been one of my most meaningful experiences. Introducing concepts like nutrition, exercise, and wellness at an early age showed me how education can empower young people to make informed choices and build healthier futures.',
    role: 'Chief Financial Officer',
    team: 'Leadership',
    subteam: 'Development',
  },
  {
    id: 276,
    name: 'Elisa Pan',
    picture: './team_pic/elisa.webp',
    hometown: 'Bay Area, CA',
    study: 'CS \'28',
    campusOrgs: ['Cru', 'WICC'],
    favoriteService: "Volunteering as a camp counselor for an overnight science camp for 5th graders!",
    role: 'Director of Software Engineering',
    team: 'Leadership',
    subteam: 'Technical',
  },
  {
    id: 2,
    name: 'Ezra Min',
    picture: './team_pic/ezra.webp',
    hometown: 'Ann Arbor, MI',
    study: 'ILR \'28',
    campusOrgs: ['Cru', 'Club Hockey', 'SEGC', '180DC'],
    favoriteService:
      'Adopt-A-Highway cleanup on a rainy Ithaca day–there\'s something beautiful about digging in the dirt with some of your best friends.',
    role: 'Chief Executive Officer',
    team: 'Leadership',
    subteam: 'Development',
  },
  {
    id: 129,
    name: 'Grace Matsuoka',
    picture: './team_pic/grace.webp',
    hometown: 'Olympia, WA',
    study: 'CS \'28',
    campusOrgs: ['Cru', 'Hack4Impact'],
    favoriteService:
      'Helping clean local trails to make them more accessible to the public back in Washington!',
    role: 'Technical Advisor',
    team: 'Student Advisory Board',
  },
  {
    id: 423,
    name: 'Juwon Byeon',
    picture: './team_pic/juwon.webp',
    hometown: 'South Korea / USA',
    study: 'CS \'29',
    campusOrgs: ['Cru', 'WICC', 'Society of Women Engineers'],
    favoriteService:
      "Volunteering to help paint the walls of an old elementary school! It was very heartwarming to see the little cuties' faces light up when the walls were being filled with their wanted drawings 🥰",
    role: 'Full-Stack Developer',
    team: 'Leadership',
    subteam: 'Technical',
  },
  {
    id: 168,
    name: 'Kate Shum',
    picture: './team_pic/kate.webp',
    hometown: 'Marlboro, NJ',
    study: 'CS \'28',
    campusOrgs: ['Bethany CCC'],
    favoriteService: "Volunteering at my local elementary school's after-school program!",
    role: 'Frontend Developer',
    team: 'Leadership',
    subteam: 'Technical',
  },
  {
    id: 280,
    name: 'Kevin Levy',
    picture: './team_pic/kevin.webp',
    hometown: 'Baldwin, NY',
    study: 'ILR \'27',
    campusOrgs: ['Big Red Sports Network', 'Scheinman Conflict Resolution Club', 'ILR Black Student Union'],
    favoriteService:
      'Serving tables during the Neighbors Helping Neighbors pasta dinner at St. Catherine of Sienna Church was a great experience. I had a lot of fun interacting with fellow Cornell Students and the Tompkins County community while setting up dinner and serving tables. I got to make new friends and eat great food too. It was one of my first experiences interacting with the community in Ithaca outside of Cornell, so I am grateful for the pleasant introduction to an amazing community by being able to assist with this event!',
    role: 'Outreach Manager',
    team: 'Leadership',
    subteam: 'Outreach',
  },
  {
    id: 12,
    name: 'Lee Brown',
    picture: './team_pic/lee.webp',
    hometown: 'Chapin, SC',
    study: 'ILR \'28',
    campusOrgs: ['Cornell Business Review', 'Cornell Votes', 'Housing and Res Life'],
    favoriteService: 'I had the wonderful opportunity to help clean trails at the Adirondacks.',
    role: 'Chief Operating Officer',
  },
  {
    id: 106,
    name: 'Leslie Baker',
    picture: './team_pic/leslie.webp',
    hometown: 'Franklin, MA',
    study: 'BME \'28',
    campusOrgs: ['Cru', 'Big Red Buddies', 'Perfect Pair', 'CU Empower', 'Society of Women Engineers'],
    favoriteService:
      'My favorite service experience was coaching 3rd and 4th grade girls\' soccer. All through high school, I was very involved in my town\'s soccer program, including volunteer coaching. Over seven seasons, I had the privilege of watching each girl grow in skill and confidence while also learning to love the game. Building connections with every player and giving them the same fun and educational soccer experience I had as a child was incredibly rewarding. Last year, I even got to see two of the girls I once coached compete in the state semifinals. Watching their growth and continued passion for soccer was one of the most fulfilling moments of my coaching experience.',
    role: 'Cornell Volunteer Corps Chapter Liaison',
    team: 'Leadership',
    subteam: 'Outreach',
  },
  {
    id: 427,
    name: 'Mikayla Thomas',
    picture: './team_pic/mikayla.webp',
    hometown: 'Westchester, NY',
    study: 'HD \'28',
    campusOrgs: ['Consulting @ Cornell', 'Medium Design Collective', 'Cornell Club Swim'],
    favoriteService:
      'Fostering and volunteering at local shelters and Guiding Eyes for the Blind to help out our four legged friends find their forever homes!',
    role: 'Digital Design Strategist',
  },
  {
    id: 220,
    name: 'Reem Nasrallah',
    picture: './team_pic/reem.webp',
    hometown: 'Queens, New York City',
    study: 'ILR \'28',
    campusOrgs: ['The Cornell Daily Sun', 'Class Councils', 'Melodramatics'],
    favoriteService:
      'Packing and distributing free meals and supplies to low-income families in NYCHA housing complexes last summer!',
    role: 'Outreach Manager',
  },
  {
    id: 142,
    name: 'Riley Smith',
    picture: './team_pic/riley.webp',
    hometown: 'Buffalo, New York',
    study: 'ILR \'28',
    campusOrgs: ['Outdoor Odyssey Guide', 'Tradition Fellow'],
    favoriteService:
      'Any time I am able to coach soccer in my hometown Buffalo, New York. There is something so special to me giving back to a community that has shaped me into the person I am today.',
    role: 'Chief Growth Officer',
    team: 'Leadership',
    subteam: 'Development',
  },
  {
    id: 15,
    name: 'Scott Fukuda',
    picture: './team_pic/scott.webp',
    hometown: 'El Segundo, CA',
    study: 'CS \'28',
    campusOrgs: ['Cru', 'CUAir'],
    favoriteService: 'Moving couches with the boys in Tyvek suits in the rain 😤',
    role: 'Chief Technology Officer',
    team: 'Leadership',
    subteam: 'Technical',
  },
  {
    id: 384,
    name: 'Shelbey Malmgren',
    picture: './team_pic/shelbey.webp',
    hometown: 'Chicago, IL',
    study: 'CogSci & Gov \'28',
    campusOrgs: ['Cornell Women\'s Rugby', 'Global Impact Club'],
    favoriteService:
      'Spending each summer supporting community food access efforts to low-income families in my hometown!',
    role: 'Outreach Manager',
    team: 'Leadership',
    subteam: 'Outreach',
  },
  {
    id: 199,
    name: 'Tayten Han',
    picture: './team_pic/tayten.webp',
    hometown: 'Simi Valley, CA',
    study: 'ILR \'28',
    campusOrgs: ['CULSR', 'M&A Club', 'Moot Court'],
    favoriteService: "Volunteering at multiple after-school programs at my local middle schools!",
    role: 'Marketing Manager',
    team: 'Leadership',
    subteam: 'Marketing',
  },
  {
    id: 17,
    name: 'William Mullins',
    picture: './team_pic/will.webp',
    hometown: 'Kearny, NJ',
    study: 'ILR \'28',
    campusOrgs: ['Sports Business Society', 'Cru', 'Cornell American Cancer Society', 'Intramural Sports'],
    favoriteService:
      "My favorite community service experience was volunteering at my town's public library. Over the summer, I helped organize events and worked with children on a variety of activities. I particularly enjoyed playing games with them, such as chess, checkers, ping pong. I was even able to improve my own arts and crafts skills while assisting with creative sessions. Volunteering at my town's library was an especially rewarding experience because it gave me the opportunity to engage with the youth in my community. Witnessing their passion and enthusiasm for learning new skills made me optimistic about the bright future of my town!",
    role: 'Chief Strategy Officer',
    team: 'Leadership',
    subteam: 'Outreach',
  },
  {
    id: 58,
    name: 'Vincent Nguyen',
    picture: './team_pic/vincent.webp',
    hometown: 'Richmond, VA',
    study: 'CS \'28',
    campusOrgs: ['Cornell Webdev', 'Cornell Class Councils', 'Cornell Beef Cattle Club'],
    favoriteService:
      "My favorite community service experience was tutoring high school students in multiple subjects. I ran a tutoring club at my high school for three years, where I worked with peers to help students with any subjects they were struggling with.",
    role: 'Full-Stack Developer',
    team: 'Leadership',
    subteam: 'Technical',
  }
];

/**
 * Quotes shown at the bottom of the opportunity detail page.
 *
 * Attributed quotes are well-documented ones about service and community.
 * Unattributed entries are CampusCares' own voice — keep them that way rather
 * than assigning them to someone.
 */
export const missionQuotes: Quote[] = [
  {
    text: 'The greatest among you shall be your servant.',
    author: 'Jesus, Matthew 23:11 ESV',
  },
  {
    text: 'No one has ever become poor by giving.',
    author: 'Anne Frank',
  },
  {
    text: 'How wonderful it is that nobody need wait a single moment before starting to improve the world.',
    author: 'Anne Frank',
  },
  {
    text: 'Alone we can do so little; together we can do so much.',
    author: 'Helen Keller',
  },
];
