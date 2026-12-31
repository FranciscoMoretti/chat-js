import { eveChannel } from "eve/channels/eve";

// Board never needs credentials for the general session API. Declaring this
// channel explicitly also prevents EVE from installing its development defaults.
export default eveChannel({ auth: [() => null] });
