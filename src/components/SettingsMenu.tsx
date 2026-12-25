import React, { Component, createRef } from "react";
import Button from "@mui/material/Button";
import ClickAwayListener from "@mui/material/ClickAwayListener";
import FormControlLabel from "@mui/material/FormControlLabel";
import Checkbox from "@mui/material/Checkbox";
import IconButton from "@mui/material/IconButton";
import { Tune } from "mdi-material-ui";
import Typography from "@mui/material/Typography";
import Slider from "@mui/material/Slider";
import { SketchPicker as SketchPickerType } from "react-color";
import type { ColorResult } from "react-color";
import Select from "@mui/material/Select";
import type { CircleState } from "./CircleCanvas";
import MenuItem from "@mui/material/MenuItem";

const sliders = [
  { key: "lineNumber", label: "Number of lines", min: 20, max: 300 },
  { key: "anchorpoints", label: "Number of anchor points", min: 5, max: 300 },
  { key: "initialAmplitude", label: "Initialization amplitude", min: 20, max: 300 },
  { key: "jitterX", label: "Anchor points jitter for x", min: 0, max: 200 },
  { key: "jitterY", label: "Anchor points jitter for y", min: 0, max: 200 },
  { key: "colorspread", label: "Max colorspread", min: 5, max: 300 }
] as const;

type SettingsMenuProps = {
  setSettings: (settings: Partial<CircleState>) => void;
  parentState: CircleState;
  pRedraw: () => void;
};

export class SettingsMenu extends Component<
  SettingsMenuProps,
  { open: boolean; displayColorPicker: boolean }
> {
  private button = createRef<HTMLButtonElement>();

  state = { open: false, displayColorPicker: false };

  handleClick = () => {
    this.setState({
      displayColorPicker: !this.state.displayColorPicker
    });
  };
  handleClose = () => {
    this.setState({ displayColorPicker: false });
  };

  handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Escape" && this.state.open) {
      this.setState({ open: false, displayColorPicker: false });
      this.button.current?.focus();
    }
  };

  handleChange = ({ rgb: { r, g, b } }: ColorResult) => {
    this.props.setSettings({ color: { r, g, b } });
  };

  handleRes = (event: any) => {
    const [width, height] = event.target.value.split(",").map(Number);
    this.props.setSettings({ width, height });
    this.props.pRedraw();
  };

  render = () => {
    const { parentState, setSettings, pRedraw } = this.props;
    const { color, wipeOnRender, randomColor } = parentState;
    const swatchStyle: React.CSSProperties = {
      padding: "5px",
      background: "#fff",
      borderRadius: "1px",
      border: "none",
      boxShadow: "0 0 0 1px rgba(0,0,0,.1)",
      display: "inline-block",
      cursor: "pointer"
    };
    const coverStyle: React.CSSProperties = {
      position: "fixed",
      top: "0px",
      right: "0px",
      bottom: "0px",
      left: "0px"
    };
    const colorStyle: React.CSSProperties = {
      width: "36px",
      height: "14px",
      borderRadius: "2px",
      background: `rgba(${color.r}, ${color.g}, ${color.b},1.0)`
    };
    const popoverStyle: React.CSSProperties = {
      position: "absolute",
      zIndex: 2
    };

    return (
      <ClickAwayListener onClickAway={() => this.setState({ open: false })}>
        <div className="settingsbutton" onKeyDown={this.handleKeyDown}>
          <IconButton
            ref={this.button}
            size="small"
            aria-label="Settings"
            aria-expanded={this.state.open}
            onClick={() => this.setState({ open: !this.state.open })}
          >
            <Tune />
          </IconButton>
          {/* App.css also shows the menu on hover */}
          <div
            className="settingsmenu"
            style={this.state.open ? { display: "block" } : undefined}
          >
            <div>
              <Typography gutterBottom>Resolution</Typography>
              <Select
                value={`${parentState.width},${parentState.height}`}
                inputProps={{ "aria-label": "Resolution" }}
                onChange={this.handleRes}
              >
                <MenuItem value={"1920,1080"}>1920x1080</MenuItem>
                <MenuItem value={"2560,1080"}>2560x1080</MenuItem>
                <MenuItem value={"2560,1440"}>2560x1440</MenuItem>
                <MenuItem value={"3440,1440"}>3440x1440</MenuItem>
                <MenuItem value={"3840,2160"}>3840x2160</MenuItem>
                <MenuItem value={"5120,2160"}>5120x2160</MenuItem>
              </Select>
              {sliders.map(({ key, label, min, max }) => (
                <React.Fragment key={key}>
                  <Typography gutterBottom>{label}</Typography>
                  <Slider
                    valueLabelDisplay="auto"
                    aria-label={label}
                    value={parentState[key]}
                    min={min}
                    max={max}
                    onChange={(_, value) => setSettings({ [key]: value })}
                  />
                </React.Fragment>
              ))}

              <p>
                <Button
                  variant="outlined"
                  className="button"
                  onClick={pRedraw}
                >
                  Render
                </Button>
              </p>

              <p>
                <FormControlLabel
                  control={<Checkbox checked={wipeOnRender} />}
                  onChange={() => setSettings({ wipeOnRender: !wipeOnRender })}
                  label="Wipe before new render"
                />
              </p>

              <p>
                <FormControlLabel
                  control={<Checkbox checked={randomColor} />}
                  onChange={() => setSettings({ randomColor: !randomColor })}
                  label="Random colors"
                />
              </p>

              <div>
                <button
                  type="button"
                  aria-label="Color"
                  style={swatchStyle}
                  onClick={this.handleClick}
                >
                  <div style={colorStyle} />
                </button>
                {this.state.displayColorPicker ? (
                  <div style={popoverStyle}>
                    <div style={coverStyle} onClick={this.handleClose} />
                    {React.createElement(SketchPickerType as any, {
                      color,
                      onChange: this.handleChange
                    })}
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      </ClickAwayListener>
    );
  };
}
