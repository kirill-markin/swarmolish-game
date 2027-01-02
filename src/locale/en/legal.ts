const contact = 'SAMO DANNI EOOD (UIC 207395566), bul. Maritsa 154, entr. D, fl. 6, apt. 14, Plovdiv 4018, Bulgaria. Email kirill@kirill-markin.com.'

export const terms = `
  <h3>Playing Swarmolish</h3>
  <p>We give you a non-exclusive licence to play Swarmolish for personal use. You can play without sharing gameplay statistics. If you need a parent or guardian to agree to these terms, ask them before playing.</p>
  <p>Do not disrupt the service or try to access other players’ data. If you play on a game portal, its own terms also apply.</p>
  <h3>Your progress</h3>
  <p>Your browser saves your campaign on this device. Clearing site data or replacing a save can erase progress. Export a save file in Settings to keep a backup or move to another device.</p>
  <p>The game may change over time. These terms do not limit your statutory rights.</p>
  <h3>Game owner and operator</h3>
  <p>${contact}</p>`

export const privacyPolicy = `
  <h3>Who handles your data</h3>
  <p>The data controller is ${contact}</p>
  <h3>Running the game</h3>
  <p>To provide the game, we store progress and preferences in your browser until replaced or cleared. Exported saves exclude analytics IDs. When sharing is on, we record imports and exports without uploading the file.</p>
  <p>Cloudflare hosts our site and analytics. It processes your IP address to deliver requests, limit abuse and determine which regional privacy settings apply. We have a legitimate interest in protecting the service. Game portals handle their own data under their privacy policies.</p>
  ${import.meta.env.VITE_SWARM_FEEDBACK === 'true' ? `
  <h3>Sending feedback</h3>
  <p>If you send feedback, we store your message, category, device type, game version and any game screenshot you attach to review your report. ${import.meta.env.VITE_SWARM_FEEDBACK_EMAIL === 'true'
    ? 'We also store your email address if you provide one for a reply.'
    : 'Please leave personal details out of your message.'} Feedback is separate from statistics, includes no analytics IDs and stays on file until manually deleted.</p>` : ''}
  <h3>Optional statistics</h3>
  <p>On our site and itch.io, we use statistics to improve gameplay, spot errors and see whether players return. On our website we also measure landing page and Bestiary visits, Play clicks and whether a game starts after a click. A random ID stored in your browser links visits over time. We don’t ask for your name or email to play.</p>
  <p>We record session and campaign IDs, times, game version, platform, device type, referral source, loading speed, frame rate, error categories and actions such as battles, captures and upgrades. We measure time in menus and periods without input, and record game progress. We do not store keystrokes, pointer positions, IP addresses or country in these events.</p>
  <p>To diagnose errors we may include the browser and operating system family, error type, loading stage, last game action and up to five positions in game scripts. We exclude raw error messages, stack traces and full URLs.</p>
  <p>Where consent is required, sharing starts only with your permission. Where sharing starts automatically, we rely on our legitimate interest in improving the game. We respect Global Privacy Control.</p>
  <h3>Your choice</h3>
  <p>You can object to sharing or withdraw consent at any time in Settings under Privacy or from the website footer. Turning sharing off removes this browser’s analytics IDs and stops new reports. Past reports remain on file. Withdrawing consent does not affect the lawfulness of earlier processing.</p>
  <h3>Storage and transfers</h3>
  <p>While sharing is on, your browser tab temporarily stores unsent game events so it can retry them after a reload. We keep received events until manually deleted, with no automatic expiry. We periodically review whether we still need them to compare game versions and measure long-term play. Older events collected under the 90-day policy still expire after 90 days.</p>
  <p>Cloudflare may process data outside the European Economic Area. Its transfer safeguards include standard contractual clauses where applicable. Contact us for a copy.</p>
  <h3>Your rights</h3>
  <p>Email us to request access, correction, deletion, restriction or a portable copy of your data. We may need your browser ID to locate your events. You can also complain to your local data protection authority or Bulgaria’s Commission for Personal Data Protection.</p>`
