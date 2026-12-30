using System;
using System.Linq;

namespace Contoso.Orders
{
    public class OrderService : IOrderService
    {
        private readonly IOrderRepository _repository;
        private const int MaxRetries = 3;
        private static int _count, _errors = 1;
        public event EventHandler Saved;

        public string Name { get; set; }
        public int Count { get; }
        public int Total { get; private set; }
        public string Title { get; set; } = "None";
        public bool IsEmpty => _items.Count == 0;
        public int Size
        {
            get { return _size; }
            set { _size = value; }
        }
        public Order this[int index] => _items[index];

        public OrderService(IOrderRepository repository) : base(repository)
        {
            _repository = repository;
        }

        ~OrderService() { Close(); }

        public void Save(Order order, bool force) { }
        public async Task<Order?> GetByIdAsync(int id) { return null; }
        public T Find<T>(int id) where T : class { return null; }
        public static void Move(int left, int top, int width, int height) { }
        protected virtual void OnSaved(ref int id, out string text) { }
        public abstract Task RunAsync();
        public static Money operator +(Money a, Money b) => a.Add(b);
        public static implicit operator int(Money value) => value.Cents;

        [TestMethod]
        [HttpGet("{id}")]
        public void Get() { }
    }

    public class Admin : User, IAuditable { }
    public abstract class Shape { }
    public sealed partial class Cache { }
    public interface IOrderService { void Save(Order order); }
    public record OrderDto(int Id, string Name);
    public struct Point { public int X; }
    public enum Status { Open, Closed = 5 }
    public delegate void Changed(int id);
}
