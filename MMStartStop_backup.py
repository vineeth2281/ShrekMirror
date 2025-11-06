#!/usr/bin/env python3
"""
Voice Activation System for Magic Mirror
Offline and fast using Vosk + sounddevice (no PyAudio)
Fixed: Releases audio device before starting Magic Mirror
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
        self.audio_stream = None

        # Audio settings
        self.sample_rate = 44100  # works best for Vosk
        self.block_size = 8000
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
                if text:
                    print(f"?? You said: '{text}'")
                    if self.activation_phrase in text:
                        print("? Magic phrase detected! Starting Magic Mirror...")
                        # CRITICAL: Stop listening BEFORE starting Magic Mirror
                        self.pause_listening()
                        self.start_magic_mirror()
            except queue.Empty:
                continue
            except Exception as e:
                print(f"? Error processing audio queue: {e}")

    def pause_listening(self):
        """Pause listening and release audio device"""
        print("?? Pausing voice recognition to free audio device...")
        self.is_listening = False
        if self.audio_stream:
            try:
                self.audio_stream.stop()
                self.audio_stream.close()
                self.audio_stream = None
                time.sleep(1)  # Give audio device time to fully release
                print("? Audio device released")
            except Exception as e:
                print(f"?? Error releasing audio device: {e}")

    def resume_listening(self):
        """Resume listening after Magic Mirror stops"""
        print("?? Resuming voice recognition...")
        self.is_listening = True
        self.blackout_screen()
        
        queue_thread = threading.Thread(target=self.process_audio_queue, daemon=True)
        queue_thread.start()

        try:
            self.audio_stream = sd.RawInputStream(
                samplerate=self.sample_rate,
                blocksize=self.block_size,
                dtype="int16",
                channels=self.channels,
                callback=self.audio_callback,
            )
            self.audio_stream.start()
            print("?? Microphone active again. Listening...")
            while self.is_listening:
                time.sleep(0.1)
        except Exception as e:
            print(f"? Audio error: {e}")
            print("Make sure you have a working microphone and correct ALSA device settings.")
            return False

        return True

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
            self.audio_stream = sd.RawInputStream(
                samplerate=self.sample_rate,
                blocksize=self.block_size,
                dtype="int16",
                channels=self.channels,
                callback=self.audio_callback,
            )
            self.audio_stream.start()
            print("?? Microphone active. Listening... (no PyAudio needed)")
            while self.is_listening:
                time.sleep(0.1)
        except Exception as e:
            print(f"? Audio error: {e}")
            print("Make sure you have a working microphone and correct ALSA device settings.")
            return False

        return True
    
    def stop_listening(self):
        """Stop voice listening"""
        self.is_listening = False
        if self.audio_stream:
            try:
                self.audio_stream.stop()
                self.audio_stream.close()
                self.audio_stream = None
            except:
                pass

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
            # Environment to disable audio in Electron/Magic Mirror
            env = os.environ.copy()
            env['PULSE_SERVER'] = '/dev/null'
            env['AUDIODEV'] = 'null'

            self.magic_mirror_process = subprocess.Popen(
                ["npm", "start"],
                cwd=os.path.dirname(os.path.abspath(__file__)),
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                env=env,
            )
            print("? Magic Mirror started successfully")
            print("?? Accessible at http://localhost:8080")
            self.monitor_magic_mirror()
        except Exception as e:
            print(f"? Error starting Magic Mirror: {e}")
            print("Make sure you're in the Magic Mirror directory and npm is installed")
            # Resume listening if Magic Mirror failed to start
            self.resume_listening()

    def monitor_magic_mirror(self):
        """Monitor Magic Mirror process and resume listening when it stops"""
        def monitor():
            try:
                stdout, stderr = self.magic_mirror_process.communicate()
                if self.magic_mirror_process.returncode != 0:
                    print(f"? Magic Mirror exited with code {self.magic_mirror_process.returncode}")
                    if stderr:
                        error_msg = stderr.decode()
                        print(f"Error: {error_msg}")
                else:
                    print("? Magic Mirror stopped normally")
                
                # Resume listening after Magic Mirror stops
                print("?? Magic Mirror stopped. Resuming voice activation...")
                time.sleep(2)  # Wait a bit before resuming
                self.resume_listening()
                
            except Exception as e:
                print(f"? Error monitoring Magic Mirror: {e}")

        monitor_thread = threading.Thread(target=monitor, daemon=True)
        monitor_thread.start()

    def stop_magic_mirror(self):
        """Stop Magic Mirror application"""
        if self.magic_mirror_process and self.magic_mirror_process.poll() is None:
            print("?? Stopping Magic Mirror...")
            try:
                self.magic_mirror_process.terminate()
                self.magic_mirror_process.wait(timeout=10)
                print("? Magic Mirror stopped")
            except subprocess.TimeoutExpired:
                print("?? Force killing Magic Mirror...")
                self.magic_mirror_process.kill()
            except Exception as e:
                print(f"? Error stopping Magic Mirror: {e}")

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
