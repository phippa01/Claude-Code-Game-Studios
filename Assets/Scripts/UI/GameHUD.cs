using System.Collections.Generic;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.UI;

/// <summary>
/// The on-screen display (Story 006), built in code at start: shift clock, deliveries, distance to the drop-off, speed,
/// boost meter, pop-ups (time added, crash, near-miss) and the Shift Over screen with restart by key, click or tap.
/// Scales with screen size so text reads on a PC monitor and a phone.
/// </summary>
public class GameHUD : MonoBehaviour
{
    /// <summary>The shift to display.</summary>
    public ShiftManager Shift;

    /// <summary>The player's car (speed, boost).</summary>
    public CarController Car;

    /// <summary>Crash impacts (no pop-up by itself; the shift's penalty event drives the crash pop-up).</summary>
    public CrashDetector Crashes;

    /// <summary>Near-misses, for the cue.</summary>
    public NearMissDetector NearMisses;

    /// <summary>Seconds after the shift ends before restart input is accepted (stops a held key restarting at once).</summary>
    public float RestartDelay = 1.2f;

    /// <summary>Canvas root, used by the touch controls to place their buttons.</summary>
    public RectTransform Root { get; private set; }

    private static readonly Color Pink = new Color(1f, 0.25f, 0.75f);
    private static readonly Color Cyan = new Color(0.25f, 0.95f, 1f);
    private static readonly Color Amber = new Color(1f, 0.68f, 0.15f);
    private static readonly Color Red = new Color(1f, 0.22f, 0.25f);
    private static readonly Color White = new Color(0.95f, 0.97f, 1f);

    private class Popup
    {
        public Text Label;
        public float Age;
    }

    private Font _font;
    private Text _clock, _deliveries, _distance, _jobInfo, _speed, _banner;
    private RectTransform _boostFill;
    private Image _boostFillImage;
    private GameObject _overPanel;
    private Text _overScore, _overBest, _overPrompt;
    private readonly List<Popup> _popups = new List<Popup>();
    private float _bannerUntil;
    private float _overAt;

    private void Awake()
    {
        _font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
        BuildCanvas();
    }

    private void Start()
    {
        Shift.DeliveryCompleted += OnDelivered;
        Shift.CrashPenalized += OnCrash;
        Shift.JobAssigned += OnJob;
        Shift.ShiftEnded += OnShiftEnded;
        if (NearMisses != null) NearMisses.NearMiss += OnNearMiss;
        ShowBanner("SHIFT START\n<size=40>FOLLOW THE AMBER BEAM</size>", Cyan, 3.5f);
    }

    private void OnDestroy()
    {
        if (Shift != null)
        {
            Shift.DeliveryCompleted -= OnDelivered;
            Shift.CrashPenalized -= OnCrash;
            Shift.JobAssigned -= OnJob;
            Shift.ShiftEnded -= OnShiftEnded;
        }
        if (NearMisses != null) NearMisses.NearMiss -= OnNearMiss;
    }

    private void Update()
    {
        float time = Shift.TimeLeft;
        bool low = time <= Shift.Tuning.LowTimeWarningSeconds;
        _clock.text = time >= 10f ? $"{Mathf.FloorToInt(time / 60f)}:{Mathf.FloorToInt(time % 60f):00}" : $"{Mathf.Max(0f, time):0.0}";
        _clock.color = low ? Color.Lerp(Red, White, 0.5f + 0.5f * Mathf.Sin(Time.time * 12f)) : White;

        _deliveries.text = Shift.Deliveries.ToString();
        if (Shift.CurrentTarget != null)
        {
            _distance.text = $"{Mathf.RoundToInt(Shift.DistanceToTarget)} m";
            _jobInfo.text = $"JOB {Shift.JobNumber}  ·  WORTH +{Shift.CurrentJobBonus:0} s";
        }

        _speed.text = $"{Mathf.RoundToInt(Car.SpeedMetersPerSecond * 3.6f)}<size=30> KM/H</size>";
        _boostFill.anchorMax = new Vector2(Mathf.Clamp01(Car.BoostFraction), 1f);
        _boostFillImage.color = Car.IsBoosting ? Color.Lerp(Pink, White, 0.3f + 0.3f * Mathf.Sin(Time.time * 30f)) : Cyan;

        UpdatePopups(Time.deltaTime);
        if (_banner.enabled && Time.time > _bannerUntil) _banner.enabled = false;

        if (_overPanel.activeSelf)
        {
            _overPrompt.color = new Color(White.r, White.g, White.b, 0.45f + 0.55f * Mathf.Abs(Mathf.Sin(Time.time * 2.5f)));
            if (Time.time - _overAt > RestartDelay && RestartPressed())
            {
                Shift.Restart();
            }
        }
    }

    private static bool RestartPressed()
    {
        Keyboard keyboard = Keyboard.current;
        if (keyboard != null && (keyboard.enterKey.wasPressedThisFrame || keyboard.numpadEnterKey.wasPressedThisFrame
            || keyboard.spaceKey.wasPressedThisFrame || keyboard.rKey.wasPressedThisFrame)) return true;
        Mouse mouse = Mouse.current;
        if (mouse != null && mouse.leftButton.wasPressedThisFrame) return true;
        Gamepad gamepad = Gamepad.current;
        if (gamepad != null && (gamepad.buttonSouth.wasPressedThisFrame || gamepad.startButton.wasPressedThisFrame)) return true;
        Touchscreen touch = Touchscreen.current;
        return touch != null && touch.primaryTouch.press.wasPressedThisFrame;
    }

    private void OnDelivered(float bonus)
    {
        AddPopup($"+{bonus:0.0} s", Amber, 72);
        ShowBanner("DELIVERED!", Amber, 1.4f);
    }

    private void OnCrash(float penalty) => AddPopup($"CRASH  -{penalty:0} s", Red, 60);

    private void OnNearMiss() => AddPopup("NEAR MISS  +BOOST", Cyan, 52);

    private void OnJob()
    {
        if (Shift.Deliveries > 0) AddPopup("NEW DROP-OFF", White, 40);
    }

    private void OnShiftEnded()
    {
        _overAt = Time.time;
        _overScore.text = Shift.Deliveries.ToString();
        _overBest.text = $"BEST THIS SESSION: {ShiftManager.BestThisSession}";
        _overPanel.SetActive(true);
        _banner.enabled = false;
    }

    private void ShowBanner(string message, Color color, float seconds)
    {
        _banner.text = message;
        _banner.color = color;
        _banner.enabled = true;
        _bannerUntil = Time.time + seconds;
    }

    private void AddPopup(string message, Color color, int size)
    {
        Text label = MakeText(Root, "Popup", size, color, TextAnchor.MiddleCenter, new Vector2(0.5f, 0.5f), new Vector2(0f, 60f), new Vector2(900f, 100f));
        label.text = message;
        // Stack new pop-ups below ones still on screen so they never overlap.
        label.rectTransform.anchoredPosition = new Vector2(0f, 60f - _popups.Count * 70f);
        _popups.Add(new Popup { Label = label });
    }

    private void UpdatePopups(float dt)
    {
        const float life = 1.6f;
        for (int i = _popups.Count - 1; i >= 0; i--)
        {
            Popup popup = _popups[i];
            popup.Age += dt;
            RectTransform rect = popup.Label.rectTransform;
            rect.anchoredPosition += new Vector2(0f, 70f * dt);
            Color c = popup.Label.color;
            c.a = Mathf.Clamp01((life - popup.Age) / 0.5f);
            popup.Label.color = c;
            float pop = popup.Age < 0.12f ? 1f + (0.12f - popup.Age) * 3f : 1f;
            rect.localScale = new Vector3(pop, pop, 1f);
            if (popup.Age >= life)
            {
                Destroy(popup.Label.gameObject);
                _popups.RemoveAt(i);
            }
        }
    }

    private void BuildCanvas()
    {
        GameObject canvasObject = new GameObject("HUD Canvas");
        canvasObject.transform.SetParent(transform, false);
        Canvas canvas = canvasObject.AddComponent<Canvas>();
        canvas.renderMode = RenderMode.ScreenSpaceOverlay;
        canvas.sortingOrder = 10;
        CanvasScaler scaler = canvasObject.AddComponent<CanvasScaler>();
        scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
        scaler.referenceResolution = new Vector2(1920f, 1080f);
        scaler.screenMatchMode = CanvasScaler.ScreenMatchMode.MatchWidthOrHeight;
        scaler.matchWidthOrHeight = 0.5f;
        Root = canvasObject.GetComponent<RectTransform>();

        // Top centre: shift clock.
        Text clockLabel = MakeText(Root, "ClockLabel", 30, Cyan, TextAnchor.UpperCenter, new Vector2(0.5f, 1f), new Vector2(0f, -22f), new Vector2(600f, 40f));
        clockLabel.text = "SHIFT CLOCK";
        _clock = MakeText(Root, "Clock", 104, White, TextAnchor.UpperCenter, new Vector2(0.5f, 1f), new Vector2(0f, -54f), new Vector2(600f, 120f));

        // Top left: deliveries (the score).
        Text deliveriesLabel = MakeText(Root, "DeliveriesLabel", 30, Cyan, TextAnchor.UpperLeft, new Vector2(0f, 1f), new Vector2(44f, -22f), new Vector2(500f, 40f));
        deliveriesLabel.text = "DELIVERIES";
        _deliveries = MakeText(Root, "Deliveries", 84, White, TextAnchor.UpperLeft, new Vector2(0f, 1f), new Vector2(44f, -54f), new Vector2(500f, 100f));

        // Top right: distance to the drop-off.
        Text distanceLabel = MakeText(Root, "DistanceLabel", 30, Amber, TextAnchor.UpperRight, new Vector2(1f, 1f), new Vector2(-44f, -22f), new Vector2(600f, 40f));
        distanceLabel.text = "DROP-OFF";
        _distance = MakeText(Root, "Distance", 72, Amber, TextAnchor.UpperRight, new Vector2(1f, 1f), new Vector2(-44f, -54f), new Vector2(600f, 90f));
        _jobInfo = MakeText(Root, "JobInfo", 28, White, TextAnchor.UpperRight, new Vector2(1f, 1f), new Vector2(-44f, -146f), new Vector2(700f, 40f));

        // Bottom centre: speed and boost meter.
        _speed = MakeText(Root, "Speed", 76, White, TextAnchor.LowerCenter, new Vector2(0.5f, 0f), new Vector2(0f, 104f), new Vector2(600f, 100f));
        Text boostLabel = MakeText(Root, "BoostLabel", 26, Cyan, TextAnchor.LowerLeft, new Vector2(0.5f, 0f), new Vector2(-260f, 74f), new Vector2(300f, 34f));
        boostLabel.text = "BOOST";
        Image boostBack = MakeImage(Root, "BoostBack", new Color(0.05f, 0.03f, 0.12f, 0.8f), new Vector2(0.5f, 0f), new Vector2(0f, 44f), new Vector2(520f, 24f));
        Image fill = MakeImage(boostBack.rectTransform, "BoostFill", Cyan, new Vector2(0f, 0.5f), Vector2.zero, Vector2.zero);
        _boostFill = fill.rectTransform;
        _boostFill.anchorMin = Vector2.zero;
        _boostFill.anchorMax = Vector2.one;
        _boostFill.offsetMin = new Vector2(3f, 3f);
        _boostFill.offsetMax = new Vector2(-3f, -3f);
        _boostFillImage = fill;

        // Centre banner.
        _banner = MakeText(Root, "Banner", 80, Cyan, TextAnchor.MiddleCenter, new Vector2(0.5f, 0.5f), new Vector2(0f, 210f), new Vector2(1600f, 220f));
        _banner.enabled = false;

        BuildShiftOverPanel();
    }

    private void BuildShiftOverPanel()
    {
        Image panel = MakeImage(Root, "ShiftOver", new Color(0.02f, 0f, 0.07f, 0.84f), new Vector2(0.5f, 0.5f), Vector2.zero, Vector2.zero);
        RectTransform rect = panel.rectTransform;
        rect.anchorMin = Vector2.zero;
        rect.anchorMax = Vector2.one;
        rect.offsetMin = Vector2.zero;
        rect.offsetMax = Vector2.zero;
        _overPanel = panel.gameObject;

        Text title = MakeText(rect, "Title", 150, Pink, TextAnchor.MiddleCenter, new Vector2(0.5f, 0.5f), new Vector2(0f, 250f), new Vector2(1600f, 180f));
        title.text = "SHIFT OVER";
        Text label = MakeText(rect, "ScoreLabel", 44, Cyan, TextAnchor.MiddleCenter, new Vector2(0.5f, 0.5f), new Vector2(0f, 110f), new Vector2(1000f, 60f));
        label.text = "DELIVERIES MADE";
        _overScore = MakeText(rect, "Score", 190, Amber, TextAnchor.MiddleCenter, new Vector2(0.5f, 0.5f), new Vector2(0f, -30f), new Vector2(1000f, 220f));
        _overBest = MakeText(rect, "Best", 44, Cyan, TextAnchor.MiddleCenter, new Vector2(0.5f, 0.5f), new Vector2(0f, -180f), new Vector2(1200f, 60f));
        _overPrompt = MakeText(rect, "Prompt", 40, White, TextAnchor.MiddleCenter, new Vector2(0.5f, 0.5f), new Vector2(0f, -300f), new Vector2(1600f, 60f));
        _overPrompt.text = "PRESS ENTER, CLICK OR TAP TO START A NEW SHIFT";

        _overPanel.SetActive(false);
    }

    /// <summary>Creates a text label with a soft dark outline so it reads over bright neon.</summary>
    /// <param name="parent">Parent rect.</param>
    /// <param name="name">Object name.</param>
    /// <param name="size">Font size at 1920x1080.</param>
    /// <param name="color">Text colour.</param>
    /// <param name="alignment">Text alignment (also used as the pivot).</param>
    /// <param name="anchor">Anchor point on the parent (0..1).</param>
    /// <param name="position">Offset from the anchor.</param>
    /// <param name="box">Size of the text box.</param>
    public Text MakeText(RectTransform parent, string name, int size, Color color, TextAnchor alignment, Vector2 anchor, Vector2 position, Vector2 box)
    {
        GameObject go = new GameObject(name);
        go.transform.SetParent(parent, false);
        Text text = go.AddComponent<Text>();
        text.font = _font;
        text.fontSize = size;
        text.fontStyle = FontStyle.Bold;
        text.color = color;
        text.alignment = alignment;
        text.supportRichText = true;
        text.horizontalOverflow = HorizontalWrapMode.Overflow;
        text.verticalOverflow = VerticalWrapMode.Overflow;
        text.raycastTarget = false;
        RectTransform rect = text.rectTransform;
        rect.anchorMin = anchor;
        rect.anchorMax = anchor;
        rect.pivot = PivotFor(alignment);
        rect.anchoredPosition = position;
        rect.sizeDelta = box;
        Outline outline = go.AddComponent<Outline>();
        outline.effectColor = new Color(0f, 0f, 0.05f, 0.85f);
        outline.effectDistance = new Vector2(2.5f, -2.5f);
        return text;
    }

    /// <summary>Creates a solid-colour rectangle.</summary>
    /// <param name="parent">Parent rect.</param>
    /// <param name="name">Object name.</param>
    /// <param name="color">Fill colour.</param>
    /// <param name="anchor">Anchor point on the parent (0..1); also the pivot.</param>
    /// <param name="position">Offset from the anchor.</param>
    /// <param name="size">Rectangle size.</param>
    public Image MakeImage(RectTransform parent, string name, Color color, Vector2 anchor, Vector2 position, Vector2 size)
    {
        GameObject go = new GameObject(name);
        go.transform.SetParent(parent, false);
        Image image = go.AddComponent<Image>();
        image.color = color;
        image.raycastTarget = false;
        RectTransform rect = image.rectTransform;
        rect.anchorMin = anchor;
        rect.anchorMax = anchor;
        rect.pivot = anchor;
        rect.anchoredPosition = position;
        rect.sizeDelta = size;
        return image;
    }

    private static Vector2 PivotFor(TextAnchor alignment)
    {
        switch (alignment)
        {
            case TextAnchor.UpperLeft: return new Vector2(0f, 1f);
            case TextAnchor.UpperCenter: return new Vector2(0.5f, 1f);
            case TextAnchor.UpperRight: return new Vector2(1f, 1f);
            case TextAnchor.MiddleLeft: return new Vector2(0f, 0.5f);
            case TextAnchor.MiddleRight: return new Vector2(1f, 0.5f);
            case TextAnchor.LowerLeft: return new Vector2(0f, 0f);
            case TextAnchor.LowerCenter: return new Vector2(0.5f, 0f);
            case TextAnchor.LowerRight: return new Vector2(1f, 0f);
            default: return new Vector2(0.5f, 0.5f);
        }
    }
}
