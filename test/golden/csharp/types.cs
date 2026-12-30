class Types
{
    List<string> names;
    Dictionary<int, List<Order>> byCustomer;
    IEnumerable<Order> orders;
    int[] numbers;
    int[,] grid;
    Order? order;
    (int Id, string Name) pair;
    (int, int, int) point;
    Task<Order> loading;
    Func<int, bool> isValid;
    Action<string> log;
    System.IO.Stream stream;
}
