#!/usr/bin/env python3
"""
Voice Activation System for Magic Mirror
Offline and fast using Vosk + sounddevice (no PyAudio)
"""

import os
import sys
import json
import time
import signal
import subprocess
import threading
import queue
from pathlib import Path

try:
    from vosk import Model, KaldiRecognizer
    import sounddevice as sd
    import platform
except ImportError as e:
    print(f"? Missing required packages: {e}")
    print("Please install required packages:")
    print("pip install vosk sounddevice")
    sys.exit(1)


class VoiceActivationSystem:
    def __init__(self):
        self.model_path = "vosk-model-small-en-us-0.15"
        self.model = None
        self.recognizer = None
        self.is_listening = False
        self.magic_mirror_process = None
        self.audio_queue = queue.Queue()
        self.activation_phrase = "mirror mirror"

        # Audio settings
        self.sample_rate = 44100  # works best for Vosk
        self.block_size = 32000
        self.channels = 1

        # Screen control
        self.screen_blacked_out = False
        self.system_platform = platform.system().lower()

        # Signal handlers
        signal.signal(signal.SIGINT, self.signal_handler)
        signal.signal(signal.SIGTERM, self.signal_handler)

    # -------------------------------
    # System Management
    # -------------------------------
    def signal_handler(self, signum, frame):
        print(f"\n?? Received signal {signum}. Shutting down gracefully...")
        self.stop_listening()
        if self.magic_mirror_process:
            self.stop_magic_mirror()
        self.restore_screen()
        sys.exit(0)

    def check_model(self):
        """Check if Vosk model exists"""
        if not os.path.exists(self.model_path):
            print(f"? Vosk model not found at {self.model_path}")
            print("Please download one from https://alphacephei.com/vosk/models")
            return False
        return True

    def load_model(self):
        """Load the Vosk model"""
        print("?? Loading Vosk model...")
        try:
            self.model = Model(self.model_path)
            self.recognizer = KaldiRecognizer(self.model, self.sample_rate)
            print("? Vosk model loaded successfully")
            return True
        except Exception as e:
            print(f"? Error loading Vosk model: {e}")
            return False

    # -------------------------------
    # Screen Control
    # -------------------------------
    def blackout_screen(self):
        """Turn screen black if DPMS available (skip in VNC)"""
        if self.screen_blacked_out:
            return
        print("?? Attempting to turn screen black...")
        try:
            dpms_check = subprocess.run(["xset", "q"], capture_output=True, text=True)
            if "DPMS is Enabled" in dpms_check.stdout or "DPMS is Disabled" in dpms_check.stdout:
                subprocess.run(["xset", "dpms", "force", "off"], check=False)
                self.screen_blacked_out = True
                print("? Screen blacked out")
            else:
                print("?? DPMS not available (probably VNC), skipping blackout")
        except Exception as e:
            print(f"?? Could not blackout screen: {e}")

    def restore_screen(self):
        """Restore screen if DPMS available"""
        if not self.screen_blacked_out:
            return
        print("?? Attempting to restore screen...")
        try:
            import subprocess
            dpms_check = subprocess.run(["xset", "q"], capture_output=True, text=True)
            if "DPMS is Enabled" in dpms_check.stdout or "DPMS is Disabled" in dpms_check.stdout:
                subprocess.run(["xset", "dpms", "force", "on"], check=False)
                subprocess.run(["xset", "s", "reset"], check=False)
                self.screen_blacked_out = False
                print("? Screen restored")
            else:
                print("?? DPMS not available (probably VNC), skipping restore")
        except Exception as e:
            print(f"?? Could not restore screen: {e}")
            
    # -------------------------------
    # Audio Capture
    # -------------------------------
    def audio_callback(self, indata, frames, time_info, status):
        """sounddevice callback"""
        if status:
            print(f"?? Audio status: {status}")
        # Convert buffer to bytes for Vosk
        audio_data = bytes(indata)
        if self.recognizer.AcceptWaveform(audio_data):
            result = json.loads(self.recognizer.Result())
            text = result.get("text", "").lower().strip()
            if text:
                self.audio_queue.put(text)

    def process_audio_queue(self):
        """Process recognized text"""
        while self.is_listening:
            try:
                text = self.audio_queue.get(timeout=1)
                if text and text not in ["huh", "uh", "um", "ah"] and len(text.split()) >= 2:
                    print(f"?? You said: '{text}'")
                    if self.activation_phrase in text:
                        print("? Magic phrase detected! Starting Magic Mirror...")
                        self.start_magic_mirror()
                    elif "go to sleep" in text:
                        print("?? Sleep phrase detected! Stopping Magic Mirror...")
                        self.stop_magic_mirror()
                        self.blackout_screen()
            except queue.Empty:
                continue
            except Exception as e:
                print(f"? Error processing audio queue: {e}")

    def start_listening(self):
        """Start continuous listening using sounddevice"""
        if not self.check_model():
            return False
        if not self.load_model():
            return False

        print("?? Starting voice activation system...")
        print(f"?? Listening for: '{self.activation_phrase}'")
        print("?? Say the magic phrase to activate Magic Mirror")
        print("?? Press Ctrl+C to stop")

        # Blackout screen when starting
        self.blackout_screen()

        self.is_listening = True

        queue_thread = threading.Thread(target=self.process_audio_queue, daemon=True)
        queue_thread.start()

        try:
            with sd.RawInputStream(
                samplerate=self.sample_rate,
                blocksize=self.block_size,
                dtype="int16",
                channels=self.channels,
                callback=self.audio_callback,
            ):
                print("?? Microphone active. Listening... (no PyAudio needed)")
                while self.is_listening:
                    time.sleep(0.05)
        except Exception as e:
            print(f"? Audio error: {e}")
            print("Make sure you have a working microphone and correct ALSA device settings.")
            return False

        return True

    def stop_listening(self):
        """Stop voice listening"""
        self.is_listening = False

    # -------------------------------
    # Magic Mirror Integration
    # -------------------------------
    def start_magic_mirror(self):
        """Start Magic Mirror application"""
        if self.magic_mirror_process and self.magic_mirror_process.poll() is None:
            print("?? Magic Mirror is already running")
            return

        print("?? Starting Magic Mirror...")
        try:
            # Restore screen when Magic Mirror starts
            self.restore_screen()
            
            home_dir = os.path.expanduser("~")
            start_script = os.path.join(home_dir, "start-all.sh")
            # Set ALSA device and disable problematic audio
            env = os.environ.copy()
            env['ALSA_CARD'] = '0'  # Use HDMI card 0
            env['AUDIODEV'] = 'hw:0,0'
            env['SDL_AUDIODRIVER'] = 'alsa'
            
            self.magic_mirror_process = subprocess.Popen(
                ["bash", start_script],
                cwd=home_dir,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                env=env,
                )

            # self.magic_mirror_process = subprocess.Popen(
                # ["npm", "start"],
                # cwd=os.path.dirname(os.path.abspath(__file__)),
                # stdout=subprocess.PIPE,
                # stderr=subprocess.PIPE,
                # env=env,
                # )
            
            # self.magic_mirror_process = subprocess.Popen(
                # ["npm", "start"],
                # cwd=os.path.dirname(os.path.abspath(__file__)),
                # stdout=subprocess.PIPE,
                # stderr=subprocess.PIPE,
            # )
            print("? Magic Mirror started successfully")
            print("?? Accessible at http://localhost:8080")
            self.monitor_magic_mirror()
        except Exception as e:
            print(f"? Error starting Magic Mirror: {e}")
            print("Make sure you're in the Magic Mirror directory and npm is installed")
    def monitor_magic_mirror(self):
        """Monitor Magic Mirror process"""
        def monitor():
            try:
                stdout, stderr = self.magic_mirror_process.communicate()
                if self.magic_mirror_process.returncode != 0:
                    print(f"? Magic Mirror exited with code {self.magic_mirror_process.returncode}")
                    if stderr:
                        print(f"Error: {stderr.decode()}")
                else:
                    print("? Magic Mirror stopped normally")
            except Exception as e:
                print(f"? Error monitoring Magic Mirror: {e}")

        monitor_thread = threading.Thread(target=monitor, daemon=True)
        monitor_thread.start()

    def stop_magic_mirror(self):
        """Stop Magic Mirror application"""
        if not self.magic_mirror_process:
            print("?? Magic Mirror process not found")
            return
            
        if self.magic_mirror_process.poll() is not None:
            print("?? Magic Mirror process already stopped")
            self.magic_mirror_process = None
            return
            
        print("?? Stopping Magic Mirror...")
        
        try:
            # First, send SIGTERM to all related processes (electron, node)
            # This is more reliable on Pi - kill child processes first
            print("  Terminating Electron and Node processes...")
            try:
                # Kill electron processes gracefully (pkill sends SIGTERM by default on Pi)
                subprocess.run(
                    ["pkill", "-f", "electron.*js/electron.js"],
                    timeout=5,
                    capture_output=True
                )
                # Also kill node processes that might be running Magic Mirror
                subprocess.run(
                    ["pkill", "-f", "node.*start:x11"],
                    timeout=5,
                    capture_output=True
                )
                # Small delay to allow graceful shutdown
                time.sleep(1)
            except Exception as e:
                print(f"  ?? Could not kill processes with pkill: {e}")
            
            # Terminate the main npm process
            self.magic_mirror_process.terminate()
            
            # Wait for the main process to terminate
            try:
                self.magic_mirror_process.wait(timeout=10)
                print("? Magic Mirror stopped")
                self.magic_mirror_process = None
            except subprocess.TimeoutExpired:
                print("?? Processes didn't stop gracefully, force killing...")
                # Force kill the main process
                try:
                    self.magic_mirror_process.kill()
                except ProcessLookupError:
                    pass
                
                # Force kill any remaining electron/node processes (SIGKILL)
                try:
                    # On Pi, -9 sends SIGKILL (force kill)
                    subprocess.run(
                        ["pkill", "-9", "-f", "electron.*js/electron.js"],
                        timeout=5,
                        capture_output=True
                    )
                    subprocess.run(
                        ["pkill", "-9", "-f", "node.*start:x11"],
                        timeout=5,
                        capture_output=True
                    )
                except Exception:
                    pass
                
                print("? Magic Mirror force killed")
                self.magic_mirror_process = None
        except ProcessLookupError:
            print("?? Magic Mirror process already terminated")
            self.magic_mirror_process = None
        except Exception as e:
            print(f"? Error stopping Magic Mirror: {e}")
            # Try to kill by process name as fallback
            try:
                subprocess.run(
                    ["pkill", "-f", "electron.*js/electron.js"],
                    timeout=5,
                    capture_output=True
                )
                print("? Attempted to kill Magic Mirror processes")
            except Exception:
                pass
            self.magic_mirror_process = None

    # -------------------------------
    # Run
    # -------------------------------
    def run(self):
        """Main run method"""
        print("?? Magic Mirror Voice Activation System")
        print("=" * 50)
        if self.start_listening():
            print("? Voice activation system started successfully")
        else:
            print("? Failed to start voice activation system")
            return False
        return True


def main():
    """Main entry point"""
    voice_system = VoiceActivationSystem()
    try:
        voice_system.run()
    except KeyboardInterrupt:
        print("\n?? Shutting down...")
    except Exception as e:
        print(f"? Unexpected error: {e}")
    finally:
        voice_system.stop_listening()
        voice_system.stop_magic_mirror()


if __name__ == "__main__":
    main()
