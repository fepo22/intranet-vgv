const { hashPassword } = require("./passwords");

function readHidden(prompt) {
  if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== "function") {
    return Promise.reject(new Error("Ejecuta este comando desde una terminal interactiva."));
  }

  return new Promise((resolve, reject) => {
    let value = "";
    const input = process.stdin;
    const onData = (chunk) => {
      for (const character of chunk) {
        if (character === "\u0003") {
          input.setRawMode(false);
          input.pause();
          reject(new Error("Operación cancelada."));
          return;
        }
        if (character === "\r" || character === "\n") {
          input.setRawMode(false);
          input.pause();
          input.removeListener("data", onData);
          process.stdout.write("\n");
          resolve(value);
          return;
        }
        if (character === "\u007f" || character === "\b") {
          value = value.slice(0, -1);
        } else if (character >= " ") {
          value += character;
        }
      }
    };

    process.stdout.write(prompt);
    input.setEncoding("utf8");
    input.setRawMode(true);
    input.resume();
    input.on("data", onData);
  });
}

async function main() {
  const password = await readHidden("Nueva contraseña (mínimo 12 caracteres): ");
  if (password.length < 12) throw new Error("La contraseña debe tener al menos 12 caracteres.");

  const confirmation = await readHidden("Repite la contraseña: ");
  if (password !== confirmation) throw new Error("Las contraseñas no coinciden.");

  process.stdout.write(`Hash para insertar en MySQL:\n${await hashPassword(password)}\n`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
