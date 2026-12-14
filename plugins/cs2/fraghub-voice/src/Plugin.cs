using CounterStrikeSharp.API;
using CounterStrikeSharp.API.Core;
using CounterStrikeSharp.API.Core.Attributes;
using CounterStrikeSharp.API.Modules.Commands;
using System;
using System.Linq;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using System.Threading.Tasks;

namespace FraghubVoice;

/// <summary>
/// Avisa a API do FragHub quando o round faca começa, com o lado de cada jogador, para a API mover
/// cada um para o canal de voz do seu time. O MatchZy executa cfg/MatchZy/knife_override.cfg ao
/// começar o faca; o instalador grava nele: fraghub_knife_start "&lt;url do webhook&gt;" "&lt;segredo&gt;".
/// </summary>
[MinimumApiVersion(80)]
public class FraghubVoicePlugin : BasePlugin
{
    public override string ModuleName => "FragHub Voice (CS2)";
    public override string ModuleVersion => "1.0.0";
    public override string ModuleAuthor => "FragHub";
    public override string ModuleDescription => "Knife round start -> FragHub API (voice channels per team)";

    private static readonly HttpClient Http = new() { Timeout = TimeSpan.FromSeconds(5) };

    public override void Load(bool hotReload)
    {
        AddCommand("fraghub_knife_start", "Avisa a API do FragHub que o round faca começou", OnKnifeStart);
    }

    private void OnKnifeStart(CCSPlayerController? caller, CommandInfo info)
    {
        if (caller != null) return; // só console/cfg do servidor: leva o segredo do webhook
        if (info.ArgCount < 3)
        {
            Console.WriteLine("[FragHub Voice] uso: fraghub_knife_start <url do webhook> <segredo>");
            return;
        }
        var url = info.GetArg(1);
        var secret = info.GetArg(2);

        // TeamNum: 2 = TR, 3 = CT. Espectador e bot ficam de fora.
        var players = Utilities.GetPlayers()
            .Where(p => p is { IsValid: true, IsBot: false, IsHLTV: false } && (p.TeamNum == 2 || p.TeamNum == 3))
            .Select(p => new { steamid = p.SteamID.ToString(), name = p.PlayerName, side = p.TeamNum == 3 ? "ct" : "t" })
            .ToList();
        var body = JsonSerializer.Serialize(new { @event = "knife_start", players });

        // Fora da thread do jogo; API fora do ar só gera log, o faca segue.
        _ = Task.Run(async () =>
        {
            try
            {
                using var req = new HttpRequestMessage(HttpMethod.Post, url)
                {
                    Content = new StringContent(body, Encoding.UTF8, "application/json"),
                };
                req.Headers.Add("x-fraghub-secret", secret);
                using var res = await Http.SendAsync(req);
                Console.WriteLine($"[FragHub Voice] knife_start: {players.Count} jogadores, API {(int)res.StatusCode}");
            }
            catch (Exception ex)
            {
                Console.WriteLine($"[FragHub Voice] API indisponível: {ex.Message}");
            }
        });
    }
}
