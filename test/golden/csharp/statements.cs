var total = a + b;
int count = 0;
string text;
total = 0;
total += 5;
total -= 5;
total *= 2;
total /= 2;
count++;
count--;
if (total > 5)
{
    Save(order, true);
}
else if (total == 5)
{
    Stop();
}
else
{
}
foreach (var order in orders)
{
    if (order.IsLate) continue;
    if (order.IsLast) break;
    Send(order);
}
for (int i = 0; i < n; i++) Add(i);
for (int i = 1; i <= n; i++) Add(i);
for (int i = n; i > 0; i -= 2) Add(i);
for (;;) { Wait(); }
while (running) Tick();
do { Read(); } while (more);
switch (status)
{
    case Status.Open:
    case Status.New:
        Start();
        break;
    case Status.Closed when force:
        if (locked) break;
        Reopen();
        break;
    default:
        Stop();
        break;
}
try
{
    Load();
}
catch (IOException ex)
{
    Retry(ex);
}
catch (HttpException ex) when (ex.Code == 404)
{
    throw;
}
catch
{
    throw new ArgumentException("Invalid id", nameof(id));
}
finally
{
    Close();
}
using var conn = Open();
using (var file = Open())
{
    Write(file);
}
lock (_sync) { Add(1); }
await _repository.FindAsync(id);
yield return item;
yield break;
return order;
