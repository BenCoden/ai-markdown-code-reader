/// <summary>Loads and saves orders. See <see cref="OrderStore"/>.</summary>
public class OrderService
{
    #region Loading

    /// <summary>
    /// Loads an <c>Order</c>.
    /// </summary>
    /// <param name="id">The number of the order.</param>
    /// <returns>The order, or null.</returns>
    public Order Load(int id)
    {
        // Look in the cache first.
        // It is faster.
        var order = cache.Get(id);
        /* Not there. */
        order ??= store.Get(id);
        // store.Save(order);
#if DEBUG
        Log(order);
#endif
        return order;
    }

    #endregion
}
