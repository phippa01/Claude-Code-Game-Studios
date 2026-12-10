using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.Controls;
using UnityEngine.UI;

/// <summary>
/// On-screen touch driving (Story 007): steer left/right buttons bottom-left, drift and boost bottom-right, and the car
/// accelerates by itself. Only appears when a touchscreen exists (a phone, or Unity's Device Simulator); on a PC without
/// touch it switches itself off and keyboard driving is untouched. Writes the same CarController fields as the keyboard.
/// </summary>
[RequireComponent(typeof(CarController))]
public class TouchCarInput : MonoBehaviour
{
    /// <summary>The HUD whose canvas holds the buttons.</summary>
    public GameHUD Hud;

    /// <summary>Button size at 1920x1080 (px).</summary>
    public float ButtonSize = 230f;

    /// <summary>Gap from the screen edge (px).</summary>
    public float Margin = 50f;

    private CarController _car;
    private RectTransform _left, _right, _drift, _boost;
    private Image _leftImage, _rightImage, _driftImage, _boostImage;
    private bool _touchActive;

    private static readonly Color Idle = new Color(0.1f, 0.05f, 0.2f, 0.45f);
    private static readonly Color Pressed = new Color(1f, 0.3f, 0.8f, 0.55f);

    private void Start()
    {
        _car = GetComponent<CarController>();
        if (Touchscreen.current == null || Hud == null)
        {
            enabled = false;
            return;
        }

        RectTransform root = Hud.Root;
        _leftImage = MakeButton(root, "<", new Vector2(0f, 0f), new Vector2(Margin, Margin), out _left);
        _rightImage = MakeButton(root, ">", new Vector2(0f, 0f), new Vector2(Margin * 2f + ButtonSize, Margin), out _right);
        _boostImage = MakeButton(root, "BOOST", new Vector2(1f, 0f), new Vector2(-Margin, Margin), out _boost);
        _driftImage = MakeButton(root, "DRIFT", new Vector2(1f, 0f), new Vector2(-Margin * 2f - ButtonSize, Margin), out _drift);
    }

    private void Update()
    {
        Touchscreen screen = Touchscreen.current;
        if (screen == null) return;

        bool left = false, right = false, drift = false, boost = false, anyTouch = false;
        foreach (TouchControl touch in screen.touches)
        {
            if (!touch.press.isPressed) continue;
            anyTouch = true;
            Vector2 point = touch.position.ReadValue();
            left |= Contains(_left, point);
            right |= Contains(_right, point);
            drift |= Contains(_drift, point);
            boost |= Contains(_boost, point);
        }

        // Touch takes over only once the screen is actually touched, so a touch-screen laptop still drives by keyboard
        // until the player taps. Until then the buttons are shown but the keyboard keeps control.
        if (!_touchActive)
        {
            if (!anyTouch) return;
            _touchActive = true;
            KeyboardCarInput keyboard = GetComponent<KeyboardCarInput>();
            if (keyboard != null) keyboard.enabled = false;
        }

        _car.Steer = (right ? 1f : 0f) - (left ? 1f : 0f);
        _car.Throttle = 1f;
        _car.DriftHeld = drift;
        _car.BoostHeld = boost;

        _leftImage.color = left ? Pressed : Idle;
        _rightImage.color = right ? Pressed : Idle;
        _driftImage.color = drift ? Pressed : Idle;
        _boostImage.color = boost ? Pressed : Idle;
    }

    private static bool Contains(RectTransform rect, Vector2 screenPoint)
    {
        // Null camera: the HUD canvas is screen-space overlay.
        return RectTransformUtility.RectangleContainsScreenPoint(rect, screenPoint, null);
    }

    private Image MakeButton(RectTransform root, string label, Vector2 anchor, Vector2 position, out RectTransform rect)
    {
        Image image = Hud.MakeImage(root, "Touch " + label, Idle, anchor, position, new Vector2(ButtonSize, ButtonSize));
        rect = image.rectTransform;
        Text text = Hud.MakeText(rect, "Label", label.Length > 1 ? 40 : 96, new Color(0.9f, 0.95f, 1f, 0.9f), TextAnchor.MiddleCenter,
            new Vector2(0.5f, 0.5f), Vector2.zero, new Vector2(ButtonSize, ButtonSize));
        text.text = label;
        return image;
    }
}
