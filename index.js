const {
  Client,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder,
  PermissionFlagsBits,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder
} = require("discord.js");

const { createClient } = require("@supabase/supabase-js");

const TOKEN = process.env.TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;
const GUILD_ID = process.env.GUILD_ID;

const client = new Client({
  intents: [GatewayIntentBits.Guilds]
});

// Connexion à Supabase (clé service_role : côté serveur uniquement)
const supabase = createClient(
  process.env.SUPABASE_URL || "",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "",
  { auth: { persistSession: false } }
);

// Renvoie les données ou lève l'erreur de Supabase
function check({ data, error }) {
  if (error) throw error;
  return data;
}

// Vérifie au démarrage que les tables existent
async function initDb() {
  check(await supabase.from("nullscup_players").select("id").limit(1));
  check(await supabase.from("nullscup_achievements").select("n").limit(1));
}

async function savePlayer(id, p) {
  const { name, points, mvp, country, tier } = p;
  check(await supabase.from("nullscup_players")
    .upsert({ id, name, points, mvp, country, tier }));
}

// Lecture par pages de 1000 (limite par défaut de l'API)
async function loadData() {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const page = check(await supabase.from("nullscup_players")
      .select("*").order("id").range(from, from + 999));
    rows.push(...page);
    if (page.length < 1000) break;
  }
  return Object.fromEntries(rows.map(p => [p.id, p]));
}

async function addAchievement(id, text) {
  check(await supabase.from("nullscup_achievements")
    .insert({ player_id: id, achievement: text }));
}

// Les 9 derniers succès, du plus récent au plus ancien
async function getAchievements(id) {
  return check(await supabase.from("nullscup_achievements")
    .select("achievement").eq("player_id", id)
    .order("n", { ascending: false }).limit(9));
}

const PICKER_PAGE_SIZE = 25;

// Tous les achievements d'un joueur, du plus récent au plus ancien
async function getAllAchievements(id) {
  return check(await supabase.from("nullscup_achievements")
    .select("n, achievement").eq("player_id", id)
    .order("n", { ascending: false }));
}

// Supprime un achievement précis, uniquement s'il appartient bien au joueur
async function deleteAchievement(playerId, n) {
  check(await supabase.from("nullscup_achievements")
    .delete().eq("n", n).eq("player_id", playerId));
}

// Menu de sélection (paginé) des achievements d'un joueur
async function achievementPicker(playerId, page) {
  const all = await getAllAchievements(playerId);
  if (all.length === 0) {
    return { content: `<@${playerId}> n'a aucun achievement.`, components: [] };
  }

  const pages = Math.ceil(all.length / PICKER_PAGE_SIZE);
  page = Math.min(Math.max(page, 0), pages - 1);
  const slice = all.slice(page * PICKER_PAGE_SIZE, (page + 1) * PICKER_PAGE_SIZE);

  const select = new StringSelectMenuBuilder()
    .setCustomId(`rmach:pick:${playerId}`)
    .setPlaceholder("Choisis l'achievement à supprimer")
    .addOptions(slice.map(a => ({
      label: a.achievement.slice(0, 100),
      value: String(a.n)
    })));

  const components = [new ActionRowBuilder().addComponents(select)];

  if (pages > 1) {
    components.push(new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`rmach:page:${playerId}:${page - 1}`)
        .setLabel("◀ Précédent")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(page === 0),
      new ButtonBuilder()
        .setCustomId(`rmach:page:${playerId}:${page + 1}`)
        .setLabel("Suivant ▶")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(page === pages - 1)
    ));
  }

  return {
    content: `Achievements de <@${playerId}> (page ${page + 1}/${pages}, ${all.length} au total) : choisis celui à supprimer.`,
    components
  };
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
    .setName("remove")
    .setDescription("Remove something from a player")
    .addSubcommand(s => s
      .setName("achievements")
      .setDescription("Remove an achievement from a player")
      .addUserOption(o =>
        o.setName("user").setDescription("Player").setRequired(true))),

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

  const data = await loadData();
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

    await savePlayer(user.id, data[user.id]);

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

    await savePlayer(user.id, data[user.id]);
    return interaction.reply("Points updated!");
  }

  if (command === "add" && interaction.options.getSubcommand() === "achievement") {
    if (!isAdmin)
      return interaction.reply({ content: "Admin only!", ephemeral: true });

    const user = interaction.options.getUser("user");
    const achievement = interaction.options.getString("achievement").trim();

    if (!data[user.id]) {
      await savePlayer(user.id, {
        name: user.username, points: 0, mvp: 0,
        country: "Unknown", tier: "Unranked"
      });
    }
    await addAchievement(user.id, achievement);

    return interaction.reply(`Achievement added to ${user.username}!`);
  }

  if (command === "remove" && interaction.options.getSubcommand() === "achievements") {
    if (!isAdmin)
      return interaction.reply({ content: "Admin only!", ephemeral: true });

    const user = interaction.options.getUser("user");
    return interaction.reply({ ...(await achievementPicker(user.id, 0)), ephemeral: true });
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

    const achievements = (await getAchievements(user.id))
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
    await savePlayer(user.id, data[user.id]);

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
    await savePlayer(user.id, data[user.id]);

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
            "/leaderboard\n/player\n/countrylb\n/mvplb\n/addpoints\n/removepoints\n/addmvp\n/settier\n/add achievement\n/remove achievements"
          )
          .setColor("Blue")
      ]
    });
  }
}

// Boutons de pagination et menu de sélection de /remove achievements
async function handleComponent(interaction) {
  const [scope, action, playerId, page] = interaction.customId.split(":");
  if (scope !== "rmach") return;

  const isAdmin = interaction.memberPermissions?.has(
    PermissionFlagsBits.Administrator
  );
  if (!isAdmin)
    return interaction.reply({ content: "Admin only!", ephemeral: true });

  await interaction.deferUpdate();

  if (interaction.isButton() && action === "page") {
    return interaction.editReply(await achievementPicker(playerId, Number(page)));
  }

  if (interaction.isStringSelectMenu() && action === "pick") {
    const n = interaction.values[0];

    const row = check(await supabase.from("nullscup_achievements")
      .select("achievement").eq("n", n).eq("player_id", playerId).maybeSingle());

    if (!row)
      return interaction.editReply({ content: "Cet achievement n'existe plus.", components: [] });

    await deleteAchievement(playerId, n);

    return interaction.editReply({
      content: `✅ Achievement supprimé de <@${playerId}> : **${row.achievement}**`,
      components: []
    });
  }
}

client.on("interactionCreate", async interaction => {
  if (!interaction.isChatInputCommand() && !interaction.isButton() && !interaction.isStringSelectMenu()) return;
  try {
    if (interaction.isChatInputCommand()) await handleCommand(interaction);
    else await handleComponent(interaction);
  } catch (error) {
    console.error(error);
    const msg = { content: "Something went wrong.", ephemeral: true };
    if (!interaction.replied) await interaction.reply(msg).catch(() => {});
  }
});

client.on("error", console.error);

if (!TOKEN || !CLIENT_ID || !GUILD_ID || !process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
  throw new Error("Missing TOKEN, CLIENT_ID, GUILD_ID, SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY!");
}

initDb()
  .then(registerCommands)
  .then(() => client.login(TOKEN))
  .catch(error => {
    console.error(error);
    process.exit(1);
  });

// Port HTTP pour le health check de l'hébergeur
require("http")
  .createServer((req, res) => res.end("OK"))
  .listen(process.env.PORT || 8000);
