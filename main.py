const {
  Client,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder,
  PermissionFlagsBits,
  EmbedBuilder
} = require("discord.js");

const fs = require("fs");

const TOKEN = process.env.TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;
const GUILD_ID = process.env.GUILD_ID;

const client = new Client({
  intents: [GatewayIntentBits.Guilds]
});

const FILE = "./players.json";

function loadData() {
  if (!fs.existsSync(FILE)) {
    fs.writeFileSync(FILE, "{}");
  }
  return JSON.parse(fs.readFileSync(FILE, "utf8"));
}

function saveData(data) {
  fs.writeFileSync(FILE, JSON.stringify(data, null, 2));
}

const commands = [
  new SlashCommandBuilder()
    .setName("addpoints")
    .setDescription("Add points to a player")
    .addUserOption(o =>
      o.setName("user").setDescription("Player").setRequired(true))
    .addIntegerOption(o =>
      o.setName("points").setDescription("Points").setMinValue(1).setRequired(true))
    .addStringOption(o =>
      o.setName("country").setDescription("Country").setRequired(false)),

  new SlashCommandBuilder()
    .setName("removepoints")
    .setDescription("Remove player points")
    .addUserOption(o =>
      o.setName("user").setDescription("Player").setRequired(true))
    .addIntegerOption(o =>
      o.setName("points").setDescription("Points").setMinValue(1).setRequired(true)),

  new SlashCommandBuilder()
    .setName("leaderboard")
    .setDescription("Show top 100 players"),

  new SlashCommandBuilder()
    .setName("player")
    .setDescription("Show player profile")
    .addUserOption(o =>
      o.setName("user").setDescription("Player").setRequired(true)),

  new SlashCommandBuilder()
    .setName("addmvp")
    .setDescription("Add MVP to player")
    .addUserOption(o =>
      o.setName("user").setDescription("Player").setRequired(true)),

  new SlashCommandBuilder()
    .setName("mvplb")
    .setDescription("Show MVP leaderboard"),

  new SlashCommandBuilder()
    .setName("countrylb")
    .setDescription("Show country leaderboard")
    .addStringOption(o =>
      o.setName("country").setDescription("Country").setRequired(true)),

  new SlashCommandBuilder()
    .setName("settier")
    .setDescription("Set player tier")
    .addUserOption(o =>
      o.setName("user").setDescription("Player").setRequired(true))
    .addStringOption(o =>
      o.setName("tier").setDescription("Tier").setRequired(true)),

  new SlashCommandBuilder()
    .setName("help")
    .setDescription("Show bot commands")
].map(c => c.toJSON());

async function registerCommands() {
  const rest = new REST({ version: "10" }).setToken(TOKEN);
  await rest.put(
    Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID),
    { body: commands }
  );
  console.log("Commands registered!");
}

client.once("ready", () => {
  console.log(`Online: ${client.user.tag}`);
});

client.on("interactionCreate", async interaction => {
  if (!interaction.isChatInputCommand()) return;

  const data = loadData();
  const command = interaction.commandName;
  const isAdmin = interaction.memberPermissions?.has(
    PermissionFlagsBits.Administrator
  );

  if (command === "addpoints") {
    if (!isAdmin)
      return interaction.reply({ content: "Admin only!", ephemeral: true });

    const user = interaction.options.getUser("user");
    const points = interaction.options.getInteger("points");
    const country = interaction.options.getString("country");

    if (!data[user.id]) {
      data[user.id] = {
        name: user.username,
        points: 0,
        mvp: 0,
        country: country || "Unknown",
        tier: "Unranked"
      };
    }

    data[user.id].points += points;
    if (country) data[user.id].country = country;
    data[user.id].name = user.username;

    saveData(data);

    return interaction.reply(
      `Added ${points} points to ${user.username}!`
    );
  }

  if (command === "removepoints") {
    if (!isAdmin)
      return interaction.reply({ content: "Admin only!", ephemeral: true });

    const user = interaction.options.getUser("user");
    const points = interaction.options.getInteger("points");

    if (!data[user.id])
      return interaction.reply("Player not found!");

    data[user.id].points = Math.max(
      0, data[user.id].points - points
    );

    saveData(data);
    return interaction.reply("Points updated!");
  }

  if (command === "leaderboard") {
    const players = Object.entries(data)
      .sort((a, b) => b[1].points - a[1].points)
      .slice(0, 100);

    const list = players.map(([id, p], i) =>
      `**#${i + 1}** <@${id}> • ${p.points}p`
    );

    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setTitle("🏆 NullsCup Leaderboard")
          .setDescription(list.join("\n") || "No players yet!")
          .setColor("Gold")
      ]
    });
  }

  if (command === "player") {
    const user = interaction.options.getUser("user");
    const p = data[user.id];

    if (!p) return interaction.reply("Player not found!");

    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setTitle(`${p.name}'s Profile`)
          .addFields(
            { name: "Points", value: `${p.points}`, inline: true },
            { name: "MVP", value: `${p.mvp}`, inline: true },
            { name: "Country", value: p.country, inline: true },
            { name: "Tier", value: p.tier, inline: true }
          )
          .setColor("Blue")
      ]
    });
  }

  if (command === "addmvp") {
    if (!isAdmin)
      return interaction.reply({ content: "Admin only!", ephemeral: true });

    const user = interaction.options.getUser("user");

    if (!data[user.id]) {
      data[user.id] = {
        name: user.username,
        points: 0,
        mvp: 0,
        country: "Unknown",
        tier: "Unranked"
      };
    }

    data[user.id].mvp++;
    saveData(data);

    return interaction.reply(`MVP added to ${user.username}!`);
  }

  if (command === "mvplb") {
    const players = Object.entries(data)
      .sort((a, b) => b[1].mvp - a[1].mvp)
      .slice(0, 100);

    const list = players.map(([id, p], i) =>
      `**#${i + 1}** <@${id}> • ${p.mvp} MVP`
    );

    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setTitle("🏅 MVP Leaderboard")
          .setDescription(list.join("\n") || "No players yet!")
          .setColor("Gold")
      ]
    });
  }

  if (command === "countrylb") {
    const country = interaction.options.getString("country");

    const players = Object.entries(data)
      .filter(([id, p]) =>
        p.country.toLowerCase() === country.toLowerCase()
      )
      .sort((a, b) => b[1].points - a[1].points);

    const list = players.map(([id, p], i) =>
      `**#${i + 1}** <@${id}> • ${p.points}p`
    );

    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setTitle(`🌍 ${country} Leaderboard`)
          .setDescription(list.join("\n") || "No players!")
          .setColor("Green")
      ]
    });
  }

  if (command === "settier") {
    if (!isAdmin)
      return interaction.reply({ content: "Admin only!", ephemeral: true });

    const user = interaction.options.getUser("user");
    const tier = interaction.options.getString("tier");

    if (!data[user.id]) {
      data[user.id] = {
        name: user.username,
        points: 0,
        mvp: 0,
        country: "Unknown",
        tier: "Unranked"
      };
    }

    data[user.id].tier = tier;
    saveData(data);

    return interaction.reply(
      `${user.username}'s tier set to ${tier}!`
    );
  }

  if (command === "help") {
    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setTitle("NullsCup Esport Commands")
          .setDescription(
            "/leaderboard\n/player\n/countrylb\n/mvplb\n/addpoints\n/removepoints\n/addmvp\n/settier"
          )
          .setColor("Blue")
      ]
    });
  }
});

if (!TOKEN || !CLIENT_ID || !GUILD_ID) {
  throw new Error("Missing TOKEN, CLIENT_ID or GUILD_ID!");
}

registerCommands()
  .then(() => client.login(TOKEN))
  .catch(console.error);
