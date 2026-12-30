public class OrderService
{
    ...
    public void Save(Order order)
    {
        if (order.IsNew)
        {
            store.Add(order);
