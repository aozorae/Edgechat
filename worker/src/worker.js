import { WorkerEntrypoint } from "cloudflare:workers";
import { deliverMuse } from "./integrations/muse.js";

export { default } from "./index.js";
export * from "./index.js";

export class MuseGateway extends WorkerEntrypoint {
  async status(target) {
    return deliverMuse(this.env, target, "working");
  }

  async reply(result) {
    return deliverMuse(this.env, result, "done");
  }
}
