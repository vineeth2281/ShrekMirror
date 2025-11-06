#!/usr/bin/env python3
"""
Voice Activation System for ShrekMirror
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
        self.shrek_mirror_process = None
        self.is_stopping = False  # Flag to track intentional stops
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
        if self.shrek_mirror_process:
            self.stop_shrek_mirror()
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
                        print("? Magic phrase detected! Starting ShrekMirror...")
                        self.start_shrek_mirror()
                    elif "go to sleep" in text:
                        print("?? Sleep phrase detected! Stopping ShrekMirror...")
                        self.stop_shrek_mirror()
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
        print("?? Say the magic phrase to activate ShrekMirror")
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
    # ShrekMirror Integration
    # -------------------------------
    def start_shrek_mirror(self):
        """Start ShrekMirror application"""
        if self.shrek_mirror_process and self.shrek_mirror_process.poll() is None:
            print("?? ShrekMirror is already running")
            return

        print("?? Starting ShrekMirror...")
        self.is_stopping = False  # Reset flag when starting
        
        # Run start-all.sh from home directory
        home_dir = os.path.expanduser("~")
        start_script = os.path.join(home_dir, "start-all.sh")
        
        try:
            # Restore screen when ShrekMirror starts
            self.restore_screen()
           
            # Set ALSA device and disable problematic audio
            env = os.environ.copy()
            env['ALSA_CARD'] = '0'  # Use HDMI card 0
            env['AUDIODEV'] = 'hw:0,0'
            env['SDL_AUDIODRIVER'] = 'alsa'
            
            self.shrek_mirror_process = subprocess.Popen(
                ["bash", start_script],
                cwd=home_dir,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                env=env,
                )
           
            # self.shrek_mirror_process = subprocess.Popen(
                # ["npm", "start"],
                # cwd=os.path.dirname(os.path.abspath(__file__)),
                # stdout=subprocess.PIPE,
                # stderr=subprocess.PIPE,
            # )
            print("? ShrekMirror started successfully")
            print("?? Accessible at http://localhost:8080")
            self.monitor_shrek_mirror()
        except Exception as e:
            print(f"? Error starting ShrekMirror: {e}")
            print(f"Make sure {start_script} exists and is executable")
    def monitor_shrek_mirror(self):
        """Monitor ShrekMirror process"""
        def monitor():
            try:
                stdout, stderr = self.shrek_mirror_process.communicate()
                # Only report if it wasn't an intentional stop
                if not self.is_stopping:
                    if self.shrek_mirror_process.returncode != 0:
                        print(f"? ShrekMirror exited with code {self.shrek_mirror_process.returncode}")
                        if stderr:
                            print(f"Error: {stderr.decode()}")
                    else:
                        print("? ShrekMirror bash script completed (background processes may still be running)")
            except Exception as e:
                if not self.is_stopping:
                    print(f"? Error monitoring ShrekMirror: {e}")

        monitor_thread = threading.Thread(target=monitor, daemon=True)
        monitor_thread.start()

    def stop_shrek_mirror(self):
        """Stop ShrekMirror application"""
        self.is_stopping = True  # Set flag to prevent false "stopped normally" message
        
        print("?? Stopping ShrekMirror...")
       
        try:
            # Kill the actual processes that start-all.sh started in background
            # These are the real processes that need to be stopped
            print("  Terminating ShrekMirror and related processes...")
            try:
                # Kill ShrekMirror node process (the one started with "node --run start")
                subprocess.run(
                    ["pkill", "-f", "node.*--run start"],
                    timeout=5,
                    capture_output=True
                )
                # Kill face recognition Python process
                subprocess.run(
                    ["pkill", "-f", "MMM-Face-Recognition-SMAI.py"],
                    timeout=5,
                    capture_output=True
                )
                # Kill electron processes gracefully (pkill sends SIGTERM by default on Pi)
                subprocess.run(
                    ["pkill", "-f", "electron.*js/electron.js"],
                    timeout=5,
                    capture_output=True
                )
                # Also kill any remaining node processes related to ShrekMirror
                subprocess.run(
                    ["pkill", "-f", "node.*ShrekMirror"],
                    timeout=5,
                    capture_output=True
                )
                # Small delay to allow graceful shutdown
                time.sleep(2)
            except Exception as e:
                print(f"  ?? Could not kill processes with pkill: {e}")
           
            # Terminate the bash script process if it's still running
            if self.shrek_mirror_process:
                if self.shrek_mirror_process.poll() is None:
                    try:
                        self.shrek_mirror_process.terminate()
                        self.shrek_mirror_process.wait(timeout=5)
                    except (subprocess.TimeoutExpired, ProcessLookupError):
                        try:
                            self.shrek_mirror_process.kill()
                        except ProcessLookupError:
                            pass
           
            # Force kill any remaining processes if they didn't stop gracefully
            print("  Checking for remaining processes...")
            try:
                # Check if processes are still running and force kill if needed
                result = subprocess.run(
                    ["pgrep", "-f", "node.*--run start"],
                    capture_output=True,
                    timeout=3
                )
                if result.returncode == 0:  # Processes still exist
                    print("  Force killing remaining processes...")
                    subprocess.run(
                        ["pkill", "-9", "-f", "node.*--run start"],
                        timeout=5,
                        capture_output=True
                    )
                    subprocess.run(
                        ["pkill", "-9", "-f", "MMM-Face-Recognition-SMAI.py"],
                        timeout=5,
                        capture_output=True
                    )
                    subprocess.run(
                        ["pkill", "-9", "-f", "electron.*js/electron.js"],
                        timeout=5,
                        capture_output=True
                    )
            except Exception:
                pass
               
            print("? ShrekMirror stopped")
            self.shrek_mirror_process = None
        except Exception as e:
            print(f"? Error stopping ShrekMirror: {e}")
            # Try to kill by process name as fallback
            try:
                subprocess.run(
                    ["pkill", "-9", "-f", "node.*--run start"],
                    timeout=5,
                    capture_output=True
                )
                subprocess.run(
                    ["pkill", "-9", "-f", "MMM-Face-Recognition-SMAI.py"],
                    timeout=5,
                    capture_output=True
                )
                subprocess.run(
                    ["pkill", "-9", "-f", "electron.*js/electron.js"],
                    timeout=5,
                    capture_output=True
                )
                print("? Attempted to force kill ShrekMirror processes")
            except Exception:
                pass
            self.shrek_mirror_process = None

    # -------------------------------
    # Run
    # -------------------------------
    def run(self):
        """Main run method"""
        print("?? ShrekMirror Voice Activation System")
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
        voice_system.stop_shrek_mirror()


if __name__ == "__main__":
    main()
