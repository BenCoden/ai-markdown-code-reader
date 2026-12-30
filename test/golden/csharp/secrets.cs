public class Settings
{
    private const string ApiKey = "k9f3-aa71";

    public void Connect(SmtpOptions options)
    {
        // The password is k9f3-aa71.
        options.Password = "k9f3-aa71";
        var key = config["Smtp:Password"];
        var connection = "Server=db1;User Id=sa;Password=k9f3-aa71;Timeout=5";
        Login(user: "OwnerA", password: "k9f3-aa71");
    }
}
