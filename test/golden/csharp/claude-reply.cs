public class OrderService
{
    private readonly IOrderRepository _repository;
    private readonly ILogger<OrderService> _logger;

    public OrderService(IOrderRepository repository, ILogger<OrderService> logger)
    {
        _repository = repository;
        _logger = logger;
    }

    public async Task<decimal> GetTotalAsync(int customerId, CancellationToken cancellationToken = default)
    {
        if (customerId <= 0)
        {
            throw new ArgumentOutOfRangeException(nameof(customerId));
        }

        var orders = await _repository.GetByCustomerAsync(customerId, cancellationToken);
        var total = 0m;

        foreach (var order in orders.Where(o => o.Status == OrderStatus.Paid))
        {
            total += order.Total;
        }

        _logger.LogInformation("Customer {CustomerId} has {Count} orders", customerId, orders.Count);
        return total;
    }
}
