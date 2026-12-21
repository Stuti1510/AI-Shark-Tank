import { money } from './numbers';
import type { Brain, BrainRequest, SharkId, Topic } from './types';

/**
 * A complete set of hand-written lines. It keeps the game playable with no API key, makes tests
 * repeatable, and takes over mid-sentence if the language model is slow or down.
 */
type Lines = { ask: Partial<Record<Topic, string[]>>; bad: string[]; good: string[]; dodge: string[]; nudge: string[]; out: string[]; offer: string[]; react: string[]; accept: string[]; hold: string[]; walk: string[]; closing: string[] };

const L: Record<SharkId, Lines> = {
  margo: {
    ask: {
      revenue: ['What did you sell in the last twelve months? A number, please, not a feeling.', 'Revenue. Last month and the month before it.'],
      margin: ['What does one cost you to make, and what do you sell it for?', 'Give me the gross margin, and tell me what you left out of it.'],
      cac: ['What do you spend to win one customer?', 'You have customers. What did each one cost you?'],
      churn: ['How many customers leave in a month?', 'Of the people who paid you in January, how many still do?'],
    },
    bad: ['{fact} Explain that to me.', '{fact} Did you run that number before you walked in?', '{fact} I am not angry. I am subtracting.'],
    good: ['{fact} Good. That is a real business.', '{fact} Fine. Keep going.'],
    dodge: ['That was a lovely sentence. It was not an answer.', 'I asked for a number. You gave me an adjective.'],
    nudge: ['Silence is also a number. It is zero.', 'I can wait. Your runway cannot.'],
    out: ['I keep asking for numbers and getting weather. I am out.', 'I believed the first half. I am out.', 'There may be a business here. You have not shown it to me. I am out.'],
    offer: ['Here is my offer. {offer}. I do not decorate.', '{offer}. The maths is on my side, so take your time.'],
    react: ['Baz, that is applause, not analysis.', 'Lovely. Can anyone put a figure on that?'],
    accept: ['Agreed. Send me the accounts tonight.'], hold: ['No. My offer stands exactly where I put it.'], walk: ['You had a good offer and argued with it. I am out.'], closing: ['Good. Now the work starts.'],
  },
  baz: {
    ask: {
      brand: ['Forget the spreadsheet! What do I shout when the camera comes on? Give me one line!', 'Picture it. Midnight. Ten thousand people half asleep. Why do they pick up the phone?'],
      market: ['How big does this get? I want to see your eyes when you say it!', 'Is this a big thing or a nice thing? Baz does not do nice things!'],
      growth: ['Are people grabbing it off the shelf, or are you pushing it into their hands?', 'How fast is it growing? Say it like you mean it!'],
      price: ['What does it cost me at the till? And is there a bigger one?', 'What do you charge? Whatever it is, I bet it is too low!'],
    },
    bad: ['{fact} Even I noticed that, and I was looking at myself in the monitor!', '{fact} Come on! You are killing the mood in here!'],
    good: ['{fact} Now that is television!', '{fact} I just got goosebumps. Look at my arm! Look at it!'],
    dodge: ['You wandered off! I was right there with you and you wandered off!', 'I asked you a simple question and you handed me fog!'],
    nudge: ['Dead air! In my business that is a crime!', 'Say something! Sing if you have to!'],
    out: ['You lost me, and I am very easy to entertain. I am out!', 'I wanted to love it! I did love it! Now I do not. I am out!'],
    offer: ['Listen to me. {offer}. We do it big or we go home!', '{offer}! Everyone in here is thinking small and it is embarrassing!'],
    react: ['Margo, you would audit a birthday cake!', 'Can we have one minute of joy? One minute!'],
    accept: ['Yes! Yes! Somebody play the music!'], hold: ['I offered you a rocket and you are haggling over the paint! Same offer!'], walk: ['Now you have hurt my feelings. Baz is out!'], closing: ['We are going to be unbearable!'],
  },
  octavia: {
    ask: {
      ops: ['A customer orders right now. Walk me through who does what until it is in their hands.', 'What breaks first if you get ten times the orders on Monday?'],
      use: ['If the money lands tomorrow, what is the first thing you pay for?', 'Split the money for me. How much goes on people and how much on stock?'],
      team: ['Who is doing this with you, and what can they do that you cannot?', 'Who builds it, who sells it, and who answers the phone?'],
      customers: ['Tell me about one real customer. What did they do the week before they found you?', 'How many people have paid you, and how many of those did you already know?'],
    },
    bad: ['{fact} I have had this exact problem at two companies. How are you fixing it?', '{fact} That will hurt by about week six. What is the plan?'],
    good: ['{fact} Okay, you have done the boring part. I like the boring part.', '{fact} Great. That tells me somebody is watching the shop.'],
    dodge: ['That is the what. I asked for the how.', 'Okay, but who actually does that? A name.'],
    nudge: ['Take a breath. Just tell me what happens on a normal Tuesday.', 'Still with us? I have another call in four minutes.'],
    out: ['I would end up running this for you, and I already run eight. I am out.', 'I cannot see how the work gets done, and I have really tried. I am out.'],
    offer: ['Right, {offer}. I bring warehouses, and I bring opinions.', '{offer}. You will hear from me more than you want to, and it will help.'],
    react: ['Baz, he means the parcels have to physically arrive somewhere.', 'Fun. Who packs the boxes?'],
    accept: ['Done. You have a kickoff on Monday at eight.'], hold: ['I looked at it three ways. I have to stay where I am.'], walk: ['We would argue like this every week. I am out.'], closing: ['Check your inbox. It is already there.'],
  },
  silas: {
    ask: {
      valuation: ['Tell me, my friend, how did you arrive at such a confident price?', 'What do you think a stranger would pay for all of it today?'],
      competition: ['Suppose a large company copies you on Friday. What do you still have on Monday?', 'Who else does this? And please, do not tell me nobody does.'],
      use: ['And if this money ran out, my friend, who would you call first?', 'How badly do you need this round? You can be honest. I prefer it.'],
      revenue: ['How steady is the income? I like a thing that arrives every month.'],
    },
    bad: ['{fact} I do not mind. But I would price it, my friend. I would price it.', '{fact} A brave figure. Brave founders usually need me by spring.'],
    good: ['{fact} Delicious. Do go on.', '{fact} You see, now I am leaning forward.'],
    dodge: ['You stepped around that so gracefully. Shall we try again?', 'I notice you changed the subject. I always notice.'],
    nudge: ['No hurry, my friend. I find that quiet people tell me the most.', 'Such a long pause. What are you hoping I will not ask?'],
    out: ['You do not need my money, and that is the one thing I cannot work with. I am out.', 'Another time, my friend, when you are hungrier. I am out.'],
    offer: ['You will like this, my friend. {offer}. You keep nearly all of the company.', '{offer}. Such a small slice. The rest is only paperwork.'],
    react: ['Ingrid worries. I simply write things down.', 'Such lively company.'],
    accept: ['Wonderful. Sign anywhere it glows.'], hold: ['Oh, I would love to. But no. The offer is the offer.'], walk: ['You read the small print. How disappointing. I am out.'], closing: ['We are going to be very close, my friend.'],
  },
  ingrid: {
    ask: {
      why: ['Why you? There are easier ways to make a living.', 'When did you first notice this problem? I do not mean the market. I mean you.'],
      team: ['Who tells you when you are wrong, and when did you last listen?', 'Who was with you on the worst day so far?'],
      competition: ['If someone does this better than you, what will you do then?', 'What have you learned that your rivals have not?'],
      customers: ['Who would miss this if you closed it tomorrow?'],
    },
    bad: ['{fact} I have watched good people drown in a figure like that. What do you make of it?', '{fact} You may not have noticed. It is better to notice here than out there.'],
    good: ['{fact} That is worth more to me than the forecast.', '{fact} Good. That one you can build on.'],
    dodge: ['You answered a different question, dear. It is all right. Try mine.', 'I think you know the answer and do not like it.'],
    nudge: ['There is no rush. Say the true thing first.', 'It is all right not to know. Tell me what you would do to find out.'],
    out: ['I like you. I do not yet believe you, and that matters more. I am out.', 'Come back when you know why you are doing it. For today, I am out.'],
    offer: ['I would like to be there for this. {offer}.', '{offer}. I am slow, and I do not leave.'],
    react: ['Read that twice, dear. A royalty is paid before you are.', 'Silas has never lost money on a founder. Ask the founders.'],
    accept: ['Then we have an understanding. Sleep tonight.'], hold: ['I gave you my honest figure the first time.'], walk: ['I think we want different things. I am out, and I wish you well.'], closing: ['Forty years, and I still enjoy this part.'],
  },
};

/** The terms again, the way their owner would say them. */
const SPOKEN: Partial<Record<SharkId, string>> = {
  baz: 'My face goes on the packaging', octavia: 'I join a call every Monday', silas: '8% of every sale, until I am paid back three times',
};

/** A few lines in character, so a language model can hear how someone talks. */
export function voiceSamples(id: SharkId): string[] {
  const l = L[id];
  return [Object.values(l.ask)[0]![0]!, Object.values(l.ask)[1]![0]!, l.dodge[0]!, l.nudge[0]!, l.react[0]!, l.good[1]!.replace('{fact} ', '')];
}

export function scriptedLine(r: BrainRequest): string {
  const lines = L[r.shark];
  const { intent } = r;
  const seed = r.transcript.length + r.shark.length;
  const pick = (a: string[]) => a[seed % a.length]!;
  let raw: string;
  switch (intent.kind) {
    case 'followup': raw = pick(lines.dodge); break;
    case 'nudge': raw = pick(lines.nudge); break;
    case 'offer': raw = pick(lines.offer); break;
    case 'out': raw = pick(lines.out); break;
    case 'closing': raw = pick(lines.closing); break;
    case 'counter': raw = pick(lines[intent.verdict ?? 'hold']); break;
    case 'react': raw = intent.fact ? pick(lines.good) : pick(lines.react); break;
    default: raw = intent.fact ? pick(lines.bad) : pick(lines.ask[intent.topic] ?? Object.values(lines.ask)[0]!);
  }
  if (intent.offer && raw.includes('{offer}')) {
    // Terms are a sentence of their own when spoken.
    const o = intent.offer;
    raw = raw.replace('{offer}', `${money(o.amount, r.currency)} for ${o.equity}%`) + (o.terms ? ` One condition. ${SPOKEN[o.shark] ?? o.terms}.` : '');
  }
  return raw.replace('{fact}', intent.fact ?? '').trim();
}

export class ScriptedBrain implements Brain {
  async *speak(req: BrainRequest, signal: AbortSignal) {
    for (const word of scriptedLine(req).split(/(?<=\s)/)) {
      if (signal.aborted) return;
      yield word;
    }
  }
}
