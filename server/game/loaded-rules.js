// Where the one-off rules of the newest precons are kept by name (effects-loaded3.js and later fill it). It imports nothing, so it is
// ready whichever module loads first.
export const late = {}; // what a module that loads later puts here (combat.js: cantBlock)
// One-off rules by name, filled by effects-loaded3.js and later: FX[name](game, ctx, ask, once, arg, eff) is the effect { fx: name, arg },
// IFS[name](game, ctx, arg) the condition { fx: name, arg }, NUM[name](game, ctx) the count 'loaded:name', OK[name](game, watcher, event, trigger)
// what lets a trigger { on: 'ev:<event type>', ok: name } go off (an object it gives becomes the event's `extra`), WORDS[name](game, object, ctx)
// the filter word fx<Name>.
export const FX = {}, IFS = {}, NUM = {}, OK = {}, WORDS = {};
// What the turn remembers for these cards, forgotten as the next one begins (turns.js)
const TURN = ['sacs', 'colorMuted', 'flyersCast', 'modifiedDied', 'nontokensIn', 'fromHandOrLibrary', 'leftCards', 'skipPart', 'fieldToYard', 'castColors', 'jacesOff', 'gates', 'whenCast', 'hitBy', 'hurtKinds', 'blockChooser', 'blockPlan', 'planThisCombat', 'hitTypes', 'putOnCreature', 'sacrificedNontoken', 'yoursDied', 'aimedAtYours', 'countersOnNow', 'freshYard', 'leftYard', 'lifeLost', 'marked'];
export const newTurn = (turn) => { for (const k of TURN) delete turn[k]; };
