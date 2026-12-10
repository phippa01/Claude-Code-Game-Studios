using System.Collections.Generic;
using UnityEngine;

/// <summary>
/// Spawns, recycles and densifies city traffic on the main-road grid (Story 004).
/// The grid is the same one the city builder lays out: (GridSize + 1) road lines each way, Spacing metres apart, starting at Origin.
/// Traffic only ever uses main roads, so alleys, plazas and the expressway stay open as shortcuts.
/// </summary>
public class TrafficSystem : MonoBehaviour
{
    /// <summary>Gameplay numbers (density, speed, spawn distances).</summary>
    public GameTuning Tuning;

    /// <summary>The shift, read for difficulty (traffic grows with jobs).</summary>
    public ShiftManager Shift;

    /// <summary>The player's car.</summary>
    public Transform Player;

    /// <summary>Inactive traffic car templates (different colours); clones are made from these.</summary>
    public TrafficCar[] Templates;

    /// <summary>Blocks per side; road lines run from 0 to GridSize.</summary>
    public int GridSize = 8;

    /// <summary>Distance between road centre lines (m).</summary>
    public float Spacing = 80f;

    /// <summary>Full road width (m).</summary>
    public float RoadWidth = 18f;

    /// <summary>Distance from the road centre line to the middle of a lane (m). Traffic drives on the right.</summary>
    public float LaneOffset = 4.5f;

    /// <summary>World position of road node (0, 0).</summary>
    public Vector3 Origin = Vector3.zero;

    /// <summary>Seconds between spawn/recycle passes.</summary>
    public float ManageInterval = 0.4f;

    /// <summary>Active traffic cars (read by the near-miss detector).</summary>
    public readonly List<TrafficCar> ActiveCars = new List<TrafficCar>();

    private readonly List<TrafficCar> _pool = new List<TrafficCar>();
    private Camera _camera;
    private float _nextManage;

    private static readonly Vector2Int[] Directions = { new Vector2Int(1, 0), new Vector2Int(-1, 0), new Vector2Int(0, 1), new Vector2Int(0, -1) };

    /// <summary>Half the intersection size (m): where a straight segment starts and ends around a node.</summary>
    public float IntersectionHalf => RoadWidth * 0.5f;

    /// <summary>World position of a road node.</summary>
    public Vector3 NodePosition(Vector2Int node)
    {
        return Origin + new Vector3(node.x * Spacing, 0f, node.y * Spacing);
    }

    /// <summary>True when the node is on the grid.</summary>
    public bool IsValidNode(Vector2Int node)
    {
        return node.x >= 0 && node.y >= 0 && node.x <= GridSize && node.y <= GridSize;
    }

    /// <summary>Right-hand direction for a travel direction on the grid.</summary>
    public static Vector3 RightOf(Vector2Int direction)
    {
        return new Vector3(direction.y, 0f, -direction.x);
    }

    /// <summary>Picks the next direction at a node: mostly straight on, never a U-turn unless there is no other way.</summary>
    public Vector2Int ChooseNextDirection(Vector2Int node, Vector2Int arrivingDirection)
    {
        Vector2Int straight = arrivingDirection;
        Vector2Int left = new Vector2Int(-arrivingDirection.y, arrivingDirection.x);
        Vector2Int right = new Vector2Int(arrivingDirection.y, -arrivingDirection.x);
        bool canStraight = IsValidNode(node + straight);
        bool canLeft = IsValidNode(node + left);
        bool canRight = IsValidNode(node + right);

        float roll = Random.value;
        if (canStraight && roll < 0.5f) return straight;
        if (canLeft && canRight) return Random.value < 0.5f ? left : right;
        if (canLeft) return left;
        if (canRight) return right;
        if (canStraight) return straight;
        return -arrivingDirection;
    }

    private void Start()
    {
        _camera = Camera.main;
        int initial = TargetCount();
        for (int i = 0; i < initial * 3 && ActiveCars.Count < initial; i++)
        {
            TrySpawn(true);
        }
    }

    private void Update()
    {
        if (Time.time < _nextManage) return;
        _nextManage = Time.time + ManageInterval;

        Vector3 player = Player.position;
        for (int i = ActiveCars.Count - 1; i >= 0; i--)
        {
            TrafficCar car = ActiveCars[i];
            if (FlatDistance(car.transform.position, player) > Tuning.TrafficDespawnDistance && !IsVisible(car.transform.position))
            {
                Recycle(car);
            }
        }

        int target = TargetCount();
        for (int attempts = 0; attempts < 6 && ActiveCars.Count < target; attempts++)
        {
            TrySpawn(false);
        }
    }

    private int TargetCount()
    {
        int steps = Shift != null ? Shift.DifficultySteps(Shift.JobNumber) : 0;
        return Mathf.Min(Tuning.TrafficMaxCount, Tuning.TrafficBaseCount + steps * Tuning.TrafficPerJob);
    }

    private void TrySpawn(bool initialFill)
    {
        Vector2Int node = new Vector2Int(Random.Range(0, GridSize + 1), Random.Range(0, GridSize + 1));
        Vector2Int direction = Directions[Random.Range(0, Directions.Length)];
        if (!IsValidNode(node + direction)) return;

        float progress = Random.Range(0.1f, 0.9f);
        Vector3 start = NodePosition(node) + new Vector3(direction.x, 0f, direction.y) * IntersectionHalf + RightOf(direction) * LaneOffset;
        Vector3 end = NodePosition(node + direction) - new Vector3(direction.x, 0f, direction.y) * IntersectionHalf + RightOf(direction) * LaneOffset;
        Vector3 position = Vector3.Lerp(start, end, progress);

        float distance = FlatDistance(position, Player.position);
        float minimum = initialFill ? Tuning.TrafficSpawnMinDistance * 0.6f : Tuning.TrafficSpawnMinDistance;
        if (distance < minimum || distance > Tuning.TrafficSpawnRadius) return;
        if (!initialFill && IsVisible(position)) return;
        // Box sits above the road surface so the ground itself is not counted as blocking.
        if (Physics.CheckBox(position + Vector3.up * 1.2f, new Vector3(2f, 0.5f, 4f), Quaternion.identity, ~0, QueryTriggerInteraction.Ignore)) return;

        TrafficCar car = TakeFromPool();
        car.Begin(this, node, direction, progress);
        ActiveCars.Add(car);
    }

    private TrafficCar TakeFromPool()
    {
        TrafficCar car;
        if (_pool.Count > 0)
        {
            car = _pool[_pool.Count - 1];
            _pool.RemoveAt(_pool.Count - 1);
        }
        else
        {
            TrafficCar template = Templates[Random.Range(0, Templates.Length)];
            car = Instantiate(template, transform);
        }
        car.gameObject.SetActive(true);
        return car;
    }

    private void Recycle(TrafficCar car)
    {
        ActiveCars.Remove(car);
        car.gameObject.SetActive(false);
        _pool.Add(car);
    }

    private bool IsVisible(Vector3 position)
    {
        if (_camera == null) return false;
        Vector3 viewport = _camera.WorldToViewportPoint(position + Vector3.up);
        return viewport.z > 0f && viewport.x > -0.15f && viewport.x < 1.15f && viewport.y > -0.15f && viewport.y < 1.15f
            && viewport.z < _camera.farClipPlane;
    }

    private static float FlatDistance(Vector3 a, Vector3 b)
    {
        a.y = 0f;
        b.y = 0f;
        return Vector3.Distance(a, b);
    }
}
