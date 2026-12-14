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
const path = require("path");
const { DatabaseSync } = require("node:sqlite");

const TOKEN = process.env.TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;
const GUILD_ID = process.env.GUILD_ID;

const client = new Client({
  intents: [GatewayIntentBits.Guilds]
});

const DATA_DIR = process.env.DATA_DIR || "./data";
fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, "players.db"));
db.exec(`CREATE TABLE IF NOT EXISTS players (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  points INTEGER NOT NULL DEFAULT 0,
  mvp INTEGER NOT NULL DEFAULT 0,
  country TEXT NOT NULL DEFAULT 'Unknown',
  tier TEXT NOT NULL DEFAULT 'Unranked'
)`);

db.exec(`CREATE TABLE IF NOT EXISTS achievements (
  player_id TEXT NOT NULL,
  achievement TEXT NOT NULL
)`);
const addAchievement = db.prepare("INSERT INTO achievements (player_id, achievement) VALUES (?, ?)");
const getAchievements = db.prepare("SELECT achievement FROM achievements WHERE player_id = ? ORDER BY rowid DESC LIMIT 9");

const upsert = db.prepare(`INSERT INTO players (id, name, points, mvp, country, tier)
  VALUES (?, ?, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET name = excluded.name, points = excluded.points,
    mvp = excluded.mvp, country = excluded.country, tier = excluded.tier`);

function savePlayer(id, p) {
  upsert.run(id, p.name, p.points, p.mvp, p.country, p.tier);
}

function loadData() {
  const rows = db.prepare("SELECT * FROM players").all();
  return Object.fromEntries(rows.map(p => [p.id, p]));
}

// Import unique de l'ancien players.json, si la base est vide
const OLD_FILE = process.env.OLD_FILE || "./players.json";
if (fs.existsSync(OLD_FILE) && Object.keys(loadData()).length === 0) {
  const old = JSON.parse(fs.readFileSync(OLD_FILE, "utf8"));
  for (const [id, p] of Object.entries(old)) savePlayer(id, p);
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
      o.setName("country").setDescription("Country").setMaxLength(50).setRequired(false)),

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
      o.setName("country").setDescription("Country").setMaxLength(50).setRequired(true)),

  new SlashCommandBuilder()
    .setName("settier")
    .setDescription("Set player tier")
    .addUserOption(o =>
      o.setName("user").setDescription("Player").setRequired(true))
    .addStringOption(o =>
      o.setName("tier").setDescription("Tier").setMaxLength(50).setRequired(true)),

  new SlashCommandBuilder()
    .setName("add")
    .setDescription("Add something to a player")
    .addSubcommand(s => s
      .setName("achievement")
      .setDescription("Add an achievement")
      .addUserOption(o =>
        o.setName("user").setDescription("Player").setRequired(true))
      .addStringOption(o =>
        o.setName("achievement").setDescription("Achievement").setMaxLength(100).setRequired(true))),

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

async function handleCommand(interaction) {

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
    const country = interaction.options.getString("country")?.trim();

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

    savePlayer(user.id, data[user.id]);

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

    savePlayer(user.id, data[user.id]);
    return interaction.reply("Points updated!");
  }

  if (command === "add" && interaction.options.getSubcommand() === "achievement") {
    if (!isAdmin)
      return interaction.reply({ content: "Admin only!", ephemeral: true });

    const user = interaction.options.getUser("user");
    const achievement = interaction.options.getString("achievement").trim();

    if (!data[user.id]) {
      savePlayer(user.id, {
        name: user.username, points: 0, mvp: 0,
        country: "Unknown", tier: "Unranked"
      });
    }
    addAchievement.run(user.id, achievement);

    return interaction.reply(`Achievement added to ${user.username}!`);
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

    const achievements = getAchievements.all(user.id)
      .reverse()
      .map(a => `🏆 ${a.achievement}`)
      .join("\n");

    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setTitle(`${p.name}'s Profile`)
          .setThumbnail(user.displayAvatarURL({ size: 256 }))
          .addFields(
            { name: "Points", value: `${p.points}`, inline: true },
            { name: "MVP", value: `${p.mvp}`, inline: true },
            { name: "Country", value: p.country, inline: true },
            { name: "Tier", value: p.tier, inline: true },
            { name: "Achievements", value: achievements || "None yet" }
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
    savePlayer(user.id, data[user.id]);

    return interaction.reply(`MVP added to ${user.username}!`);
  }

  if (command === "mvplb") {
    const players = Object.entries(data)
      .filter(([, p]) => p.mvp > 0)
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
    const country = interaction.options.getString("country")?.trim();

    const players = Object.entries(data)
      .filter(([id, p]) =>
        p.country.toLowerCase() === country.toLowerCase()
      )
      .sort((a, b) => b[1].points - a[1].points)
      .slice(0, 100);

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
    const tier = interaction.options.getString("tier").trim();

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
    savePlayer(user.id, data[user.id]);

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
            "/leaderboard\n/player\n/countrylb\n/mvplb\n/addpoints\n/removepoints\n/addmvp\n/settier\n/add achievement"
          )
          .setColor("Blue")
      ]
    });
  }
}

client.on("interactionCreate", async interaction => {
  if (!interaction.isChatInputCommand()) return;
  try {
    await handleCommand(interaction);
  } catch (error) {
    console.error(error);
    const msg = { content: "Something went wrong.", ephemeral: true };
    if (!interaction.replied) await interaction.reply(msg).catch(() => {});
  }
});

client.on("error", console.error);

if (!TOKEN || !CLIENT_ID || !GUILD_ID) {
  throw new Error("Missing TOKEN, CLIENT_ID or GUILD_ID!");
}

registerCommands()
  .then(() => client.login(TOKEN))
  .catch(console.error);

// Port HTTP pour le health check de l'hébergeur
require("http")
  .createServer((req, res) => res.end("OK"))
  .listen(process.env.PORT || 8000);
