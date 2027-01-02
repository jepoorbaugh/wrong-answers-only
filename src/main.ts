import { initFirebase } from "./server/firebase";
import { GameController } from "./game/controller";
import { GAME_VERSION, GameEngine } from "./game/engine";
import { UI } from "./ui";
import { RoomDatabase } from "./server/roomDb";

const ui = new UI();
let serverNow: () => number = () => Date.now();
const engine = new GameEngine({ now: () => serverNow() });
const controller = new GameController(ui, engine);

controller.bindUI();

async function init(): Promise<void> {
  try {
    const client = await initFirebase();
    serverNow = client.getServerNow;
    controller.attachRepository(new RoomDatabase(client.db, client.user.uid));
    ui.setConnectionStatus(`Connected. Ready to play! · V${GAME_VERSION}`);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (message.startsWith("Setup needed:")) {
      ui.setConnectionStatus(message);
    } else {
      ui.setConnectionStatus(`Connection problem: ${message}`);
      console.error(e);
    }
  }
}

void init();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((e) => console.log("Service worker:", e));
  });
}
