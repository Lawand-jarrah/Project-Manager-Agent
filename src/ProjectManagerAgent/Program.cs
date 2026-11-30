using System.Text.Json;
using System.Text.Json.Serialization;
using OpenAI.Audio;
using OpenAI.Chat;
using ProjectManagerAgent.Agent;
using ProjectManagerAgent.Endpoints;
using ProjectManagerAgent.Services;

var builder = WebApplication.CreateBuilder(args);
DotEnv.Load(builder.Environment.ContentRootPath);
var apiKey = Environment.GetEnvironmentVariable("OPENAI_API_KEY");

if (string.IsNullOrWhiteSpace(apiKey))
{
    Console.Error.WriteLine("Missing OPENAI_API_KEY. Set it in your environment or in a .env file (see .env.example).");
    return 1;
}

var settings = builder.Configuration.GetSection("OpenAI");
var chatModel = settings["Model"] ?? "gpt-6-luna";
var reasoningEffort = settings["ReasoningEffort"] ?? "none";
var transcriptionModel = settings["TranscriptionModel"] ?? "gpt-4o-mini-transcribe";
var speechModel = settings["SpeechModel"] ?? "gpt-4o-mini-tts";
var voice = settings["Voice"] ?? "alloy";
var maxSteps = settings.GetValue("MaxSteps", 10);

var tasksFile = Path.Combine(builder.Environment.ContentRootPath, builder.Configuration["Storage:TasksFile"] ?? "data/tasks.json");

builder.Services.ConfigureHttpJsonOptions(options => options.SerializerOptions.Converters.Add(new JsonStringEnumConverter(JsonNamingPolicy.CamelCase)));

builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton(sp => new TaskStore(tasksFile, sp.GetRequiredService<TimeProvider>()));
builder.Services.AddSingleton<SessionStore>();
builder.Services.AddSingleton<AgentTools>();
builder.Services.AddSingleton(new AgentOptions(maxSteps));
builder.Services.AddSingleton<IChatModel>(new OpenAiChatModel(new ChatClient(chatModel, apiKey), reasoningEffort));
builder.Services.AddSingleton<AgentService>();
builder.Services.AddSingleton(new SpeechService(new AudioClient(transcriptionModel, apiKey), new AudioClient(speechModel, apiKey), new SpeechOptions(voice)));

var app = builder.Build();

app.UseDefaultFiles();
app.UseStaticFiles();
app.MapApi();

app.Run();
return 0;

public partial class Program;