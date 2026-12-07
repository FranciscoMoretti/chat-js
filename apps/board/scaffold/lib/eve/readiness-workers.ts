import { application } from "../../application.config";

export const readinessWorkers = Object.keys(application.workers);
